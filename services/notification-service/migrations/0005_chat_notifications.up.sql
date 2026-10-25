CREATE INDEX idx_notifications_chat_unread
ON notification.notifications(recipient_id,(data->>'conversation_id'))
WHERE kind='chat.message' AND read_at IS NULL;
