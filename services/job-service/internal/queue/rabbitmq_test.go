package queue

import (
	"context"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

// A listener that accepts and drops every connection stands in for a broker that is up at the TCP
// level but never completes the AMQP handshake.
func deadBroker(t *testing.T) (url string, accepted *atomic.Int32) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	accepted = new(atomic.Int32)
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			accepted.Add(1)
			_ = c.Close()
		}
	}()
	return "amqp://guest:guest@" + ln.Addr().String() + "/", accepted
}

func TestRabbitPublisher_Construct_DoesNotDial(t *testing.T) {
	url, accepted := deadBroker(t)
	p := NewRabbitPublisher(url)
	time.Sleep(100 * time.Millisecond)
	if n := accepted.Load(); n != 0 {
		t.Fatalf("constructor opened %d connections; job-service must start while the broker is down", n)
	}
	if err := p.Close(); err != nil {
		t.Fatalf("Close on a publisher that never dialed: %v", err)
	}
}

func TestRabbitPublisher_PublishToBrokerThatFails_ReturnsErrorEachTime(t *testing.T) {
	url, accepted := deadBroker(t)
	p := NewRabbitPublisher(url)
	for i := 1; i <= 2; i++ { // the second call must dial again, not stick to the first failure
		if err := p.Publish(context.Background(), ExchangePlatformEvents, "job.closed", []byte(`{}`), "id"); err == nil {
			t.Fatalf("publish %d succeeded against a broker that drops connections", i)
		}
		if n := accepted.Load(); int(n) != i {
			t.Fatalf("after publish %d the broker saw %d dials, want %d", i, n, i)
		}
	}
}

func TestRabbitPublisher_MalformedURL_ErrorDoesNotEchoPassword(t *testing.T) {
	p := NewRabbitPublisher("amqp://guest:hunter2@127.0.0.1:5672/%zz")
	err := p.Publish(context.Background(), ExchangePlatformEvents, "job.closed", []byte(`{}`), "id")
	if err == nil {
		t.Fatal("publish with an unparseable URL succeeded")
	}
	if strings.Contains(err.Error(), "hunter2") {
		t.Fatalf("the error (which the relay logs) leaks the broker password: %v", err)
	}
}

func TestRabbitPublisher_PublishAfterClose_ErrorsWithoutDialing(t *testing.T) {
	url, accepted := deadBroker(t)
	p := NewRabbitPublisher(url)
	if err := p.Close(); err != nil {
		t.Fatal(err)
	}
	if err := p.Publish(context.Background(), ExchangePlatformEvents, "job.closed", []byte(`{}`), "id"); err == nil {
		t.Fatal("Publish after Close succeeded")
	}
	if n := accepted.Load(); n != 0 {
		t.Fatalf("a closed publisher dialed %d times", n)
	}
}

// TEST_RABBITMQ_URL points at a disposable broker (never the dev stack); skipped without it.
func TestRabbitPublisher_Roundtrip_RedialsAfterConnectionDies(t *testing.T) {
	url := os.Getenv("TEST_RABBITMQ_URL")
	if url == "" {
		t.Skip("TEST_RABBITMQ_URL not set")
	}
	ctx := context.Background()
	p := NewRabbitPublisher(url)
	t.Cleanup(func() { _ = p.Close() })

	// The first publish dials and declares the exchange; nothing is bound yet, so the broker drops it.
	if err := p.Publish(ctx, ExchangePlatformEvents, "job.probe", []byte(`{}`), "warm-up"); err != nil {
		t.Fatalf("first publish (dials lazily): %v", err)
	}
	// A throwaway queue bound to the exchange plays the consumer.
	conn, err := amqp.Dial(url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	ch, err := conn.Channel()
	if err != nil {
		t.Fatal(err)
	}
	q, err := ch.QueueDeclare("", false, true, true, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := ch.QueueBind(q.Name, "job.*", ExchangePlatformEvents, false, nil); err != nil {
		t.Fatal(err)
	}
	msgs, err := ch.Consume(q.Name, "", true, true, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	expect := func(id string) {
		t.Helper()
		select {
		case m := <-msgs:
			if m.MessageId != id || m.RoutingKey != "job.closed" || string(m.Body) != `{"a":1}` || m.DeliveryMode != amqp.Persistent {
				t.Fatalf("got id %q key %q body %q mode %d", m.MessageId, m.RoutingKey, m.Body, m.DeliveryMode)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("message %q never arrived", id)
		}
	}

	if err := p.Publish(ctx, ExchangePlatformEvents, "job.closed", []byte(`{"a":1}`), "one"); err != nil {
		t.Fatal(err)
	}
	expect("one")

	_ = p.conn.Close() // the broker restarted, as far as the publisher can tell
	if err := p.Publish(ctx, ExchangePlatformEvents, "job.closed", []byte(`{"a":1}`), "two"); err != nil {
		t.Fatalf("publish after the connection died: %v", err)
	}
	expect("two")
}
