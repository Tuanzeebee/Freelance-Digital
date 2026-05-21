package email

// Sender sends transactional emails via SMTP.
type Sender interface {
	Send(to, subject, body string) error
}
