-- Enhancement for WhatsApp Live Chat Feature
-- Created: 2026-01-16
-- Purpose: Add indexes and optimize for real-time chat functionality

-- Add composite index for conversation queries (improves performance)
CREATE INDEX IF NOT EXISTS idx_wa_incoming_phone_received 
ON wa_incoming_messages(sender_phone, received_at DESC);

-- Add index for unread message queries
CREATE INDEX IF NOT EXISTS idx_wa_incoming_unread_phone 
ON wa_incoming_messages(is_read, sender_phone) 
WHERE is_read = false;

-- Add index for sent messages by recipient
CREATE INDEX IF NOT EXISTS idx_wa_logs_recipient_sent 
ON wa_message_logs(recipient_phone, sent_at DESC) 
WHERE status IN ('sent', 'delivered', 'read');

-- Add columns for better conversation tracking (if not exists)
DO $$ 
BEGIN
    -- Add replied_by column to track which admin replied
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'wa_message_logs' 
        AND column_name = 'replied_by'
    ) THEN
        ALTER TABLE wa_message_logs 
        ADD COLUMN replied_by INTEGER REFERENCES users(id);
    END IF;

    -- Add conversation_id for better thread management
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'wa_incoming_messages' 
        AND column_name = 'conversation_id'
    ) THEN
        ALTER TABLE wa_incoming_messages 
        ADD COLUMN conversation_id VARCHAR(100);
    END IF;

    -- Add tags for conversation categorization
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'wa_incoming_messages' 
        AND column_name = 'tags'
    ) THEN
        ALTER TABLE wa_incoming_messages 
        ADD COLUMN tags TEXT[];
    END IF;
END $$;

-- Create view for quick conversation access
CREATE OR REPLACE VIEW vw_wa_conversations AS
WITH latest_incoming AS (
    SELECT DISTINCT ON (sender_phone)
        sender_phone,
        sender_name,
        message_content,
        received_at,
        is_read
    FROM wa_incoming_messages
    ORDER BY sender_phone, received_at DESC
),
unread_counts AS (
    SELECT sender_phone, COUNT(*) as unread_count
    FROM wa_incoming_messages
    WHERE is_read = false
    GROUP BY sender_phone
),
sent_counts AS (
    SELECT recipient_phone, COUNT(*) as sent_count,
           MAX(sent_at) as last_sent_at
    FROM wa_message_logs
    WHERE status IN ('sent', 'delivered', 'read')
    GROUP BY recipient_phone
)
SELECT 
    li.sender_phone,
    li.sender_name,
    li.message_content as last_message,
    li.received_at as last_message_time,
    COALESCE(uc.unread_count, 0) as unread_count,
    COALESCE(sc.sent_count, 0) as sent_count,
    sc.last_sent_at,
    CASE 
        WHEN li.received_at > sc.last_sent_at OR sc.last_sent_at IS NULL 
        THEN 'incoming'
        ELSE 'outgoing'
    END as last_message_type,
    CASE 
        WHEN li.received_at > sc.last_sent_at OR sc.last_sent_at IS NULL 
        THEN li.received_at
        ELSE sc.last_sent_at
    END as last_activity
FROM latest_incoming li
LEFT JOIN unread_counts uc ON li.sender_phone = uc.sender_phone
LEFT JOIN sent_counts sc ON li.sender_phone = sc.recipient_phone
ORDER BY last_activity DESC;

-- Add helpful comment
COMMENT ON VIEW vw_wa_conversations IS 
'Optimized view for WhatsApp conversations list showing latest message, unread count, and activity';

-- Create function to get conversation history efficiently
CREATE OR REPLACE FUNCTION get_conversation_history(
    p_phone VARCHAR(20),
    p_limit INTEGER DEFAULT 100,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id INTEGER,
    direction VARCHAR(10),
    content TEXT,
    message_type VARCHAR(30),
    media_url TEXT,
    timestamp TIMESTAMP,
    is_read BOOLEAN,
    sender_name VARCHAR(200),
    status VARCHAR(30)
) AS $$
BEGIN
    RETURN QUERY
    WITH all_messages AS (
        SELECT 
            i.id,
            'incoming'::VARCHAR(10) as direction,
            i.message_content as content,
            i.message_type,
            i.media_url,
            i.received_at as timestamp,
            i.is_read,
            i.sender_name,
            NULL::VARCHAR(30) as status
        FROM wa_incoming_messages i
        WHERE i.sender_phone = p_phone
        
        UNION ALL
        
        SELECT 
            l.id,
            'outgoing'::VARCHAR(10) as direction,
            l.message_content as content,
            l.message_type,
            l.media_url,
            l.sent_at as timestamp,
            true as is_read,
            l.recipient_name as sender_name,
            l.status
        FROM wa_message_logs l
        WHERE l.recipient_phone = p_phone
        AND l.status IN ('sent', 'delivered', 'read', 'failed')
    )
    SELECT * FROM all_messages
    ORDER BY timestamp DESC
    LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- Add helpful comment
COMMENT ON FUNCTION get_conversation_history IS 
'Retrieves complete conversation history between admin and customer, combining incoming and outgoing messages';

-- Grant necessary permissions (adjust role names as needed)
-- GRANT SELECT ON vw_wa_conversations TO your_app_role;
-- GRANT EXECUTE ON FUNCTION get_conversation_history TO your_app_role;

-- Success message
DO $$
BEGIN
    RAISE NOTICE 'WhatsApp Live Chat enhancement migration completed successfully!';
    RAISE NOTICE 'New indexes created for better performance';
    RAISE NOTICE 'Conversation view created: vw_wa_conversations';
    RAISE NOTICE 'Helper function created: get_conversation_history()';
END $$;
