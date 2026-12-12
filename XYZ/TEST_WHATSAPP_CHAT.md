# WhatsApp Live Chat - Testing Guide

## Quick Test Checklist ✅

### 1. Backend Route Verification
Run these commands to test the new endpoints:

```bash
# Test 1: Get conversations list
curl -X GET http://localhost:5000/api/whatsapp/conversations \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# Test 2: Get unread count
curl -X GET http://localhost:5000/api/whatsapp/conversations/unread/count \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# Test 3: Get conversation history
curl -X GET http://localhost:5000/api/whatsapp/conversations/919876543210 \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# Test 4: Send a reply
curl -X POST http://localhost:5000/api/whatsapp/conversations/919876543210/reply \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "Thank you for contacting us!"}'

# Test 5: Mark conversation as read
curl -X PUT http://localhost:5000/api/whatsapp/conversations/919876543210/mark-read \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### 2. Database Migration Test

```sql
-- Check if migration ran successfully
SELECT tablename, indexname 
FROM pg_indexes 
WHERE tablename = 'wa_incoming_messages';

-- Should show:
-- idx_wa_incoming_phone_received
-- idx_wa_incoming_unread_phone

-- Test the conversation view
SELECT * FROM vw_wa_conversations LIMIT 5;

-- Test the conversation history function
SELECT * FROM get_conversation_history('919876543210', 50, 0);
```

### 3. Frontend Testing Steps

#### A. Access the Feature
1. Login as admin
2. Navigate to Admin → WhatsApp Management
3. Click "Live Chat" tab
4. Verify UI loads without errors

#### B. Test Conversation List
1. ✅ Conversations display in sidebar
2. ✅ Unread count badge shows on conversations
3. ✅ Search box filters conversations
4. ✅ "Show unread only" checkbox works
5. ✅ Click conversation opens chat area

#### C. Test Chat Interface
1. ✅ Messages display in correct order (oldest to newest)
2. ✅ Incoming messages on left with white background
3. ✅ Outgoing messages on right with green background
4. ✅ Message timestamps show correctly
5. ✅ Status icons display (✓, ✓✓, etc.)
6. ✅ Auto-scroll to latest message

#### D. Test Reply Functionality
1. ✅ Type message in input box
2. ✅ Press Enter sends message
3. ✅ Shift+Enter creates new line
4. ✅ "Sending..." state shows during send
5. ✅ Message appears in chat after sending
6. ✅ Customer receives on WhatsApp
7. ✅ Toast notification confirms send

#### E. Test Auto-Refresh
1. ✅ Have customer send new message
2. ✅ Wait 10 seconds
3. ✅ New message appears automatically
4. ✅ Unread count updates
5. ✅ Conversation moves to top of list

#### F. Test Mark as Read
1. ✅ Open conversation with unread messages
2. ✅ Unread badge disappears
3. ✅ Messages marked as read in DB
4. ✅ Unread count decreases

### 4. Browser Console Tests

Open browser console and run:

```javascript
// Test API calls
const testAPIs = async () => {
  try {
    // Get conversations
    const conv = await fetch('/api/whatsapp/conversations', {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });
    console.log('Conversations:', await conv.json());

    // Get unread count
    const unread = await fetch('/api/whatsapp/conversations/unread/count', {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });
    console.log('Unread:', await unread.json());

  } catch (err) {
    console.error('Test failed:', err);
  }
};

testAPIs();
```

### 5. Performance Testing

```sql
-- Check query performance
EXPLAIN ANALYZE 
SELECT * FROM vw_wa_conversations 
WHERE sender_phone LIKE '%9876%' 
LIMIT 20;

-- Should show index usage and execution time < 50ms

-- Test with large dataset
INSERT INTO wa_incoming_messages (instance_id, sender_phone, sender_name, message_content)
SELECT 1, '91' || lpad((random() * 10000000000)::text, 10, '0'), 
       'Test User ' || generate_series, 
       'Test message ' || generate_series
FROM generate_series(1, 1000);

-- Re-run conversation query - should still be fast
```

### 6. Edge Case Testing

#### Empty States
- ✅ No conversations: Shows "No conversations yet" message
- ✅ No messages in conversation: Shows "No messages" placeholder
- ✅ All read: Unread filter shows empty state

#### Error Handling
- ✅ WhatsApp disconnected: Shows error toast
- ✅ Network error: Auto-retry with notification
- ✅ Invalid phone: Backend validation error
- ✅ Send failure: Shows red status indicator

#### Boundary Conditions
- ✅ Very long messages: Text wraps correctly
- ✅ Special characters: Displays properly (emojis, symbols)
- ✅ Rapid clicking: No duplicate sends
- ✅ Multiple tabs: Both update independently

### 7. Mobile Testing

Test on mobile devices:
- ✅ Responsive layout
- ✅ Touch scrolling works
- ✅ Keyboard doesn't cover input
- ✅ Tap to select conversation
- ✅ Swipe navigation (if applicable)

## Expected Results ✨

### Conversations List
```
✅ Shows all unique phone numbers with conversations
✅ Latest message preview visible
✅ Unread count badge (green background)
✅ Sorted by latest activity (most recent first)
✅ Customer name or "Unknown" if no name
✅ Phone number displayed
✅ Time indicator (5m ago, 2h ago, 2d ago, etc.)
```

### Chat Interface
```
✅ WhatsApp-style bubble design
✅ Green bubbles for outgoing (right-aligned)
✅ White bubbles for incoming (left-aligned)
✅ Timestamps on each message
✅ Status indicators on outgoing messages
✅ Smooth scrolling
✅ Auto-scroll to bottom on new message
```

### Real-time Updates
```
✅ Conversations refresh every 10 seconds (silent)
✅ Messages refresh every 10 seconds (silent)
✅ Unread count refreshes every 15 seconds
✅ No loading spinners during auto-refresh
✅ Scroll position preserved during update
```

## Common Issues & Solutions 🔧

### Issue: "Conversations not loading"
**Check:**
1. Backend server running?
2. WhatsApp connected?
3. Database has incoming messages?
4. Browser console for errors?

**Solution:**
```bash
# Check backend logs
cd backend
npm run dev  # Look for errors

# Check database
psql -d your_database -c "SELECT COUNT(*) FROM wa_incoming_messages;"
```

### Issue: "Cannot send reply"
**Check:**
1. WhatsApp instance status = 'connected'?
2. Valid phone number format?
3. Network connectivity?

**Solution:**
```sql
-- Check WhatsApp status
SELECT instance_name, status, phone_number 
FROM wa_instances 
WHERE is_active = true;

-- If disconnected, reconnect from Status tab
```

### Issue: "Messages not auto-updating"
**Check:**
1. Auto-refresh interval working?
2. Component still mounted?
3. No JavaScript errors?

**Solution:**
- Clear browser cache
- Check browser console
- Verify interval is not cleared

### Issue: "Slow performance with many messages"
**Check:**
1. Indexes created?
2. Database analyzed?

**Solution:**
```sql
-- Recreate indexes
DROP INDEX IF EXISTS idx_wa_incoming_phone_received;
CREATE INDEX idx_wa_incoming_phone_received 
ON wa_incoming_messages(sender_phone, received_at DESC);

-- Analyze tables
ANALYZE wa_incoming_messages;
ANALYZE wa_message_logs;

-- Vacuum if needed
VACUUM ANALYZE wa_incoming_messages;
```

## Load Testing 📊

### Simulate High Load

```javascript
// Generate test conversations
const generateTestData = async () => {
  for (let i = 0; i < 100; i++) {
    await fetch('/api/whatsapp/conversations/9198765432' + i.toString().padStart(2, '0') + '/reply', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message: `Test message ${i}` })
    });
    await new Promise(r => setTimeout(r, 100)); // Rate limit
  }
};
```

### Monitor Performance

```sql
-- Check query execution time
EXPLAIN ANALYZE 
SELECT * FROM vw_wa_conversations LIMIT 50;

-- Should complete in < 50ms even with 10,000+ conversations

-- Check index usage
SELECT schemaname, tablename, indexname, idx_scan, idx_tup_read, idx_tup_fetch
FROM pg_stat_user_indexes
WHERE tablename = 'wa_incoming_messages';

-- idx_scan should increase with queries
```

## Security Testing 🔒

### Test Authentication
```bash
# Should fail without token
curl http://localhost:5000/api/whatsapp/conversations
# Expected: 401 Unauthorized

# Should work with admin token
curl -H "Authorization: Bearer ADMIN_TOKEN" \
  http://localhost:5000/api/whatsapp/conversations
# Expected: 200 OK with data

# Should fail with user (non-admin) token
curl -H "Authorization: Bearer USER_TOKEN" \
  http://localhost:5000/api/whatsapp/conversations
# Expected: 403 Forbidden
```

### Test Input Validation
```bash
# Test SQL injection
curl -X POST http://localhost:5000/api/whatsapp/conversations/123'; DROP TABLE users;--/reply \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "test"}'
# Expected: Handled safely (parameterized queries)

# Test XSS
curl -X POST http://localhost:5000/api/whatsapp/conversations/919876543210/reply \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message": "<script>alert(\"xss\")</script>"}'
# Expected: Message sent as plain text, no script execution
```

## Sign-off Checklist ✅

Before marking as production-ready:

- [ ] All backend routes respond correctly
- [ ] Database migration applied successfully
- [ ] Frontend loads without console errors
- [ ] Can view conversations list
- [ ] Can open individual conversations
- [ ] Can send replies successfully
- [ ] Customer receives replies on WhatsApp
- [ ] Auto-refresh works (10-second interval)
- [ ] Unread counts update correctly
- [ ] Mark as read functionality works
- [ ] Search and filter work
- [ ] Mobile responsive design verified
- [ ] Performance acceptable (< 1 second load)
- [ ] No memory leaks (test 30+ minute session)
- [ ] Error handling works (network errors, etc.)
- [ ] Security tests passed
- [ ] Load tested with 100+ conversations
- [ ] Documentation reviewed
- [ ] Team trained on feature usage

---

**Test Date**: __________  
**Tested By**: __________  
**Status**: ⬜ Passed | ⬜ Failed | ⬜ Needs Review  
**Notes**: _______________________________________________
