package queue

import (
	"context"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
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

// The tests below need a disposable broker: TEST_RABBITMQ_URL (never the dev stack); skipped without it.

func brokerURL(t *testing.T) string {
	t.Helper()
	url := os.Getenv("TEST_RABBITMQ_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_RABBITMQ_URL not set")
		}
		t.Skip("TEST_RABBITMQ_URL not set")
	}
	return url
}

// bindQueue plays the consumer: a throwaway queue bound to ExchangePlatformEvents with key. It
// declares the exchange itself (same arguments as the publisher), so it can run before any publish.
func bindQueue(t *testing.T, url, key string) <-chan amqp.Delivery {
	t.Helper()
	conn, err := amqp.Dial(url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	ch, err := conn.Channel()
	if err != nil {
		t.Fatal(err)
	}
	if err := ch.ExchangeDeclare(ExchangePlatformEvents, "topic", true, false, false, false, nil); err != nil {
		t.Fatal(err)
	}
	q, err := ch.QueueDeclare("", false, true, true, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := ch.QueueBind(q.Name, key, ExchangePlatformEvents, false, nil); err != nil {
		t.Fatal(err)
	}
	msgs, err := ch.Consume(q.Name, "", true, true, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	return msgs
}

func expectMessage(t *testing.T, msgs <-chan amqp.Delivery, id, key string) {
	t.Helper()
	select {
	case m := <-msgs:
		if m.MessageId != id || m.RoutingKey != key || string(m.Body) != `{"a":1}` || m.DeliveryMode != amqp.Persistent {
			t.Fatalf("got id %q key %q body %q mode %d", m.MessageId, m.RoutingKey, m.Body, m.DeliveryMode)
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("message %q never arrived", id)
	}
}

func TestRabbitPublisher_Roundtrip_RedialsAfterConnectionDies(t *testing.T) {
	url, ctx := brokerURL(t), context.Background()
	msgs := bindQueue(t, url, "job.*")
	p := NewRabbitPublisher(url)
	t.Cleanup(func() { _ = p.Close() })

	if err := p.Publish(ctx, ExchangePlatformEvents, "job.closed", []byte(`{"a":1}`), "one"); err != nil { // dials lazily
		t.Fatal(err)
	}
	expectMessage(t, msgs, "one", "job.closed")

	_ = p.conn.Close() // the broker restarted, as far as the publisher can tell
	if err := p.Publish(ctx, ExchangePlatformEvents, "job.closed", []byte(`{"a":1}`), "two"); err != nil {
		t.Fatalf("publish after the connection died: %v", err)
	}
	expectMessage(t, msgs, "two", "job.closed")

	_ = p.ch.Close() // only the channel died; the reopened one must be in confirm mode again
	if err := p.Publish(ctx, ExchangePlatformEvents, "job.closed", []byte(`{"a":1}`), "three"); err != nil {
		t.Fatalf("publish after the channel died: %v", err)
	}
	expectMessage(t, msgs, "three", "job.closed")
}

// A message nobody can receive must come back as an error, so the outbox row stays pending; a plain
// publish would report success and the broker would drop it.
func TestRabbitPublisher_Unroutable_ErrorsUntilAQueueIsBound(t *testing.T) {
	url, ctx := brokerURL(t), context.Background()
	p := NewRabbitPublisher(url)
	t.Cleanup(func() { _ = p.Close() })
	bound, unbound := "confirm-test."+uuid.NewString(), "confirm-test."+uuid.NewString()

	err := p.Publish(ctx, ExchangePlatformEvents, bound, []byte(`{"a":1}`), "lost")
	if err == nil || !strings.Contains(err.Error(), "no queue bound") {
		t.Fatalf("publish with no bound queue = %v, want the broker's return as an error", err)
	}
	if strings.Contains(err.Error(), url) {
		t.Fatalf("the error leaks the broker URL: %v", err)
	}

	msgs := bindQueue(t, url, bound)
	if err := p.Publish(ctx, ExchangePlatformEvents, bound, []byte(`{"a":1}`), "kept"); err != nil {
		t.Fatalf("publish after a queue was bound: %v", err)
	}
	expectMessage(t, msgs, "kept", bound)

	// the publisher stays usable after a return, and one return never fails the next publish
	if err := p.Publish(ctx, ExchangePlatformEvents, unbound, []byte(`{"a":1}`), "lost-again"); err == nil {
		t.Fatal("publish to an unbound key succeeded")
	}
	if err := p.Publish(ctx, ExchangePlatformEvents, bound, []byte(`{"a":1}`), "kept-too"); err != nil {
		t.Fatalf("publish after an earlier return: %v", err)
	}
	expectMessage(t, msgs, "kept-too", bound)
}
