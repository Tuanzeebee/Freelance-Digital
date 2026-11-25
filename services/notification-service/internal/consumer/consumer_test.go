package consumer

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

func TestDecide_PermanentAck_TransientRequeueThenDLQ(t *testing.T) {
	transient := errors.New("connection refused")
	cases := []struct {
		name        string
		err         error
		redelivered bool
		want        Disposition
	}{
		{"success", nil, false, Ack},
		{"success after a redelivery", nil, true, Ack},
		{"permanent", usecase.ErrPermanent, false, Ack},
		{"permanent, wrapped like Ingest does", fmt.Errorf("usecase.Ingest: %w", usecase.ErrPermanent), false, Ack},
		{"permanent on a redelivery", usecase.ErrPermanent, true, Ack},
		{"transient, first delivery", transient, false, Requeue},
		{"transient, wrapped", fmt.Errorf("usecase.Ingest: %w", transient), false, Requeue},
		{"transient again after the requeue", transient, true, DeadLetter},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := Decide(c.err, c.redelivered); got != c.want {
				t.Fatalf("Decide(%v, %v) = %d, want %d", c.err, c.redelivered, got, c.want)
			}
		})
	}
}

// fakeAck records how a delivery was settled, so requeue runs without a broker.
type fakeAck struct{ requeued chan bool }

func (a fakeAck) Ack(uint64, bool) error    { return nil }
func (a fakeAck) Reject(uint64, bool) error { return nil }
func (a fakeAck) Nack(_ uint64, _ bool, requeue bool) error {
	a.requeued <- requeue
	return nil
}

// With prefetch 1 a requeued message comes straight back: without the wait, a database restart of
// a few seconds would dead-letter every event that arrives during it.
func TestRequeue_TransientFailure_WaitsThenNacksForRequeue(t *testing.T) {
	ack := fakeAck{make(chan bool, 1)}
	start := time.Now()
	requeue(context.Background(), amqp.Delivery{Acknowledger: ack}, 200*time.Millisecond)
	if waited := time.Since(start); waited < 200*time.Millisecond {
		t.Fatalf("nacked after %v, want the 200ms wait first", waited)
	}
	if !<-ack.requeued {
		t.Fatal("nacked without requeue")
	}
}

func TestRequeue_ContextCancelled_NacksAtOnce(t *testing.T) {
	ack := fakeAck{make(chan bool, 1)}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	start := time.Now()
	requeue(ctx, amqp.Delivery{Acknowledger: ack}, time.Hour)
	if waited := time.Since(start); waited > time.Second {
		t.Fatalf("waited %v after shutdown began", waited)
	}
	if !<-ack.requeued {
		t.Fatal("nacked without requeue")
	}
}

// A real broker is needed for the rest: TEST_RABBITMQ_URL points at a disposable RabbitMQ (never
// the dev stack; the test declares the durable queues notification-service.events and .dlq).

type delivery struct{ exchange, key, messageID, body string }

// publisher publishes with mandatory=true and publisher confirms, like job-service's relay, so a
// message no queue is bound for is reported back instead of silently dropped.
type publisher struct {
	t       *testing.T
	ch      *amqp.Channel
	confirm chan amqp.Confirmation
	returns chan amqp.Return
}

func newPublisher(t *testing.T, url string) *publisher {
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
	for _, ex := range exchanges {
		if err := ch.ExchangeDeclare(ex, "topic", true, false, false, false, nil); err != nil {
			t.Fatal(err)
		}
	}
	if err := ch.Confirm(false); err != nil {
		t.Fatal(err)
	}
	return &publisher{t: t, ch: ch, confirm: ch.NotifyPublish(make(chan amqp.Confirmation, 8)), returns: ch.NotifyReturn(make(chan amqp.Return, 8))}
}

// publish reports whether some queue received the message.
func (p *publisher) publish(d delivery) bool {
	p.t.Helper()
	err := p.ch.PublishWithContext(context.Background(), d.exchange, d.key, true, false, amqp.Publishing{
		DeliveryMode: amqp.Persistent, MessageId: d.messageID, Body: []byte(d.body),
	})
	if err != nil {
		p.t.Fatal(err)
	}
	<-p.confirm
	select {
	case <-p.returns:
		return false
	default:
		return true
	}
}

func TestRun_FiveKeysRouted_TransientDeadLetteredOnce_PermanentDropped(t *testing.T) {
	url := os.Getenv("TEST_RABBITMQ_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_RABBITMQ_URL not set")
		}
		t.Skip("TEST_RABBITMQ_URL not set")
	}
	pub := newPublisher(t, url)
	for _, q := range []string{queueName, deadLetterQueue} { // start clean: a durable queue keeps stale bindings
		if _, err := pub.ch.QueueDelete(q, false, false, false); err != nil {
			t.Fatal(err)
		}
	}
	calls := make(chan delivery, 16)
	ingest := func(_ context.Context, exchange, key string, body []byte, id string) error {
		calls <- delivery{exchange, key, id, string(body)}
		switch string(body) {
		case "transient":
			return errors.New("database down")
		case "permanent":
			return fmt.Errorf("usecase.Ingest: %w", usecase.ErrPermanent)
		}
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { _ = Run(ctx, url, ingest); close(done) }()
	t.Cleanup(func() { cancel(); <-done })
	next := func() delivery {
		t.Helper()
		select {
		case d := <-calls:
			return d
		case <-time.After(10 * time.Second):
			t.Fatal("no delivery within 10s")
			return delivery{}
		}
	}

	// every key the service must receive is accepted (a mandatory publish is not returned) and
	// reaches ingest unchanged; retry while the consumer is still declaring its bindings. The list
	// is spelled out here, not taken from bindings, so dropping a binding fails this test.
	for _, k := range [][2]string{
		{"fdasmart.events", "job.proposal_submitted"}, {"fdasmart.events", "job.proposal_withdrawn"}, {"fdasmart.events", "job.closed"},
		{"asset.events", "detection.completed"}, {"asset.events", "registry.confirmed"},
		// wave 1 (spec 2026-10-20-dot1 D19: bound before job-service emits them)
		{"fdasmart.events", "job.proposal_rejected"}, {"fdasmart.events", "job.invitation_created"},
		{"fdasmart.events", "job.updated"}, {"fdasmart.events", "job.nda_version_created"},
		// wave 2 contracts (spec 2026-10-21-dot2 D12)
		{"fdasmart.events", "job.contract_sent"}, {"fdasmart.events", "job.contract_changed"},
		{"fdasmart.events", "job.contract_party_signed"}, {"fdasmart.events", "job.contract_signed"},
		{"fdasmart.events", "job.contract_declined"}, {"fdasmart.events", "job.contract_cancelled"},
		// wave 2 part B: the board signal (bound before job-service emits it)
		{"fdasmart.events", "job.board_changed"},
		// Đợt 3 part B: termination, its reply and reopening (bound before job-service emits them)
		{"fdasmart.events", "job.contract_terminated"}, {"fdasmart.events", "job.contract_termination_response"},
		{"fdasmart.events", "job.reopened"},
		// Đợt 3 part C: start plan, progress, reminder and warning (bound before job-service emits them)
		{"fdasmart.events", "job.contract_start_planned"}, {"fdasmart.events", "job.contract_progress"},
		{"fdasmart.events", "job.contract_reminder"}, {"fdasmart.events", "job.contract_overdue"},
		// deliveries: submission, revision, acceptance and completion (bound before job-service emits them)
		{"fdasmart.events", "job.delivery_submitted"}, {"fdasmart.events", "job.delivery_revision_requested"},
		{"fdasmart.events", "job.delivery_accepted"}, {"fdasmart.events", "job.contract_completed"},
		// milestone payment records (ADR-062 G10, bound before job-service emits them)
		{"fdasmart.events", "job.payment_declared"}, {"fdasmart.events", "job.payment_confirmed"},
		{"fdasmart.events", "job.payment_contested"},
		// dispute-service (ADR-006): disputes and violations
		{"fdasmart.events", "dispute.opened"}, {"fdasmart.events", "dispute.seller_responded"},
		{"fdasmart.events", "dispute.escalated"}, {"fdasmart.events", "dispute.decided"},
		{"fdasmart.events", "dispute.appealed"}, {"fdasmart.events", "dispute.resolved"},
		{"fdasmart.events", "dispute.withdrawn"},
		{"fdasmart.events", "violation.frozen"}, {"fdasmart.events", "violation.unfrozen"},
		{"fdasmart.events", "violation.rejected"}, {"fdasmart.events", "violation.enforced"},
		{"fdasmart.events", "violation.closed"}, {"fdasmart.events", "violation.restored"},
	} {
		want := delivery{k[0], k[1], "id-" + k[1], "ok"}
		accepted := false
		for i := 0; i < 50 && !accepted; i++ {
			if accepted = pub.publish(want); !accepted {
				time.Sleep(100 * time.Millisecond)
			}
		}
		if !accepted {
			t.Fatalf("%s/%s: no queue is bound for it", k[0], k[1])
		}
		if got := next(); got != want {
			t.Fatalf("got %+v, want %+v", got, want)
		}
	}
	if pub.publish(delivery{usecase.ExchangePlatformEvents, "job.not_bound", "x", "ok"}) {
		t.Fatal("a key nobody bound must be returned to a mandatory publisher")
	}

	// a transient failure is retried once, reconnectDelay later (so a short database restart is
	// ridden out), then parked in the dead-letter queue
	trans := delivery{usecase.ExchangePlatformEvents, usecase.TopicJobClosed, "id-transient", "transient"}
	pub.publish(trans)
	first := next()
	failedAt := time.Now()
	second := next()
	if first != trans || second != trans {
		t.Fatalf("want the original delivery and one redelivery, got %+v then %+v", first, second)
	}
	if gap := time.Since(failedAt); gap < reconnectDelay-500*time.Millisecond {
		t.Fatalf("redelivered %v after the failure, want about %v", gap, reconnectDelay)
	}
	var parked amqp.Delivery
	for i := 0; i < 50; i++ {
		d, ok, err := pub.ch.Get(deadLetterQueue, true)
		if err != nil {
			t.Fatal(err)
		}
		if ok {
			parked = d
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if parked.MessageId != "id-transient" || string(parked.Body) != "transient" ||
		parked.Headers["x-original-routing-key"] != usecase.TopicJobClosed || parked.Headers["x-original-exchange"] != usecase.ExchangePlatformEvents {
		t.Fatalf("dead-lettered message not as expected: %+v", parked)
	}

	// a permanent failure is acked on the first delivery: with prefetch 1 the next message only
	// arrives if it was, and a requeue would put it back first
	pub.publish(delivery{usecase.ExchangePlatformEvents, usecase.TopicJobClosed, "id-permanent", "permanent"})
	pub.publish(delivery{usecase.ExchangePlatformEvents, usecase.TopicJobClosed, "id-after", "ok"})
	if got := next(); got.body != "permanent" {
		t.Fatalf("got %+v, want the permanent message", got)
	}
	if got := next(); got.messageID != "id-after" {
		t.Fatalf("got %+v, want the message after the permanent one (it was not acked)", got)
	}
	if _, ok, _ := pub.ch.Get(deadLetterQueue, true); ok {
		t.Fatal("a permanent failure must not reach the dead-letter queue")
	}
}
