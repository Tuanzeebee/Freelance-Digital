package queue

import (
	"errors"
	"fmt"
	"testing"
)

func TestDecide_PermanentAcked_TransientRetriedOnceThenDeadLettered(t *testing.T) {
	transient := errors.New("db down")
	permanent := fmt.Errorf("bad payload: %w", ErrPermanent)
	cases := []struct {
		err         error
		redelivered bool
		want        Disposition
	}{
		{nil, false, Ack},
		{nil, true, Ack},
		{permanent, false, Ack},
		{permanent, true, Ack},
		{transient, false, Requeue},
		{transient, true, DeadLetter},
	}
	for _, c := range cases {
		if got := Decide(c.err, c.redelivered); got != c.want {
			t.Errorf("Decide(%v, %v) = %v, want %v", c.err, c.redelivered, got, c.want)
		}
	}
}
