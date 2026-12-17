/**
 * WhatsApp Controller - API Endpoints
 * Handles WhatsApp instance management, messaging, and administration
 * 
 * @module controllers/whatsappController
 */

const { pool } = require('../config/db');

// Lazy-load whatsappService to avoid blocking server startup
function getWhatsAppService() {
    return require('../services/whatsappService');
}

/**
 * Create new WhatsApp instance
 * POST /api/whatsapp/instances/create
 */
exports.createInstance = async (req, res) => {
    try {
        const { instanceName = 'default', instanceType, deviceCode, storeId, counterId, ownerName } = req.body;
        const whatsappService = getWhatsAppService();
        const result = await whatsappService.createInstance(instanceName, {
            instanceType,
            deviceCode,
            storeId,
            counterId,
            ownerName,
        });
        res.json(result);
    } catch (error) {
        console.error('Error creating WhatsApp instance:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create WhatsApp instance',
            error: error.message
        });
    }
};

/**
 * Get instance status and QR code
 * GET /api/whatsapp/instances/:instanceName/status
 */
exports.getInstanceStatus = async (req, res) => {
    try {
        const { instanceName } = req.params;
        
        const whatsappService = getWhatsAppService();
        const result = await whatsappService.getInstanceStatus(instanceName);
        
        res.json(result);
    } catch (error) {
        console.error('Error getting instance status:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get instance status',
            error: error.message
        });
    }
};

/**
 * List all instances
 * GET /api/whatsapp/instances
 */
exports.listInstances = async (req, res) => {
    try {
        const whatsappService = getWhatsAppService();
        const result = await pool.query(
            `SELECT i.id, i.instance_name, i.phone_number, i.status, i.connected_at,
                    i.created_at, i.is_active, i.is_default, i.instance_type, i.device_code,
                    i.store_id, i.counter_id, i.owner_name, i.last_error,
                    s.name AS store_name, c.counter_name
             FROM wa_instances i
             LEFT JOIN src_stores s ON s.id = i.store_id
             LEFT JOIN src_pos_counters c ON c.id = i.counter_id
             ORDER BY i.is_default DESC, (i.instance_name = 'default') DESC, i.created_at DESC`
        );

        const enriched = result.rows.map((row) => {
            const mem = whatsappService.instances?.get(row.instance_name);
            return {
                ...row,
                live_status: mem?.state || (row.status === 'connected' && !mem ? 'reconnecting' : row.status),
                ready_for_messages: Boolean(mem?.readyForMessages),
                phone_number: mem?.phoneNumber || row.phone_number,
                last_error: mem?.lastError || row.last_error || null,
            };
        });

        res.json({
            success: true,
            instances: enriched
        });
    } catch (error) {
        console.error('Error listing instances:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to list instances',
            error: error.message
        });
    }
};

exports.setDefaultInstance = async (req, res) => {
    try {
        const { instanceName } = req.params;
        const exists = await pool.query('SELECT id FROM wa_instances WHERE instance_name = $1 LIMIT 1', [instanceName]);
        if (!exists.rows.length) {
            return res.status(404).json({ success: false, message: 'WhatsApp instance not found' });
        }
        await pool.query('UPDATE wa_instances SET is_default = (instance_name = $1), updated_at = CURRENT_TIMESTAMP', [instanceName]);
        res.json({ success: true, message: `"${instanceName}" set as System Default WhatsApp instance` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * Disconnect instance
 * POST /api/whatsapp/instances/:instanceName/disconnect
 */
exports.disconnectInstance = async (req, res) => {
    try {
        const { instanceName } = req.params;
        
        const whatsappService = getWhatsAppService();
        const result = await whatsappService.disconnectInstance(instanceName);
        
        res.json(result);
    } catch (error) {
        console.error('Error disconnecting instance:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to disconnect instance',
            error: error.message
        });
    }
};

/**
 * Send manual message
 * POST /api/whatsapp/send
 */
exports.sendMessage = async (req, res) => {
    try {
        const { phone, message, instanceName = null, mode = 'auto_fallback', recipientName = '' } = req.body;

        if (!phone || !message) {
            return res.status(400).json({
                success: false,
                message: 'Phone and message are required'
            });
        }

        const whatsappService = getWhatsAppService();
        const result = await whatsappService.sendText(phone, message, {
            instanceName,
            mode,
            messageType: 'manual',
            recipientName,
            metadata: { admin_id: req.user?.id || null },
        });

        res.json({
            success: true,
            message: `Message sent successfully via ${result.instanceName}${result.senderPhone ? ` (+${result.senderPhone})` : ''}`,
            data: result
        });
    } catch (error) {
        console.error('Error sending message:', error);
        res.status(error.status || 500).json({
            success: false,
            message: error.message || 'Failed to send message',
            code: error.code || null,
        });
    }
};

exports.testConnection = async (req, res) => {
    try {
        const { phone, instanceName = null, mode = 'auto_fallback', customMessage = '' } = req.body;
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Recipient test phone number is required' });
        }
        const whatsappService = getWhatsAppService();
        const msg = customMessage.trim() || `✅ *Shri Ram Clothings — WhatsApp Connectivity Test*\n\nYour WhatsApp server connection is live and ready to send invoices, PDFs, and alerts!\n🕒 ${new Date().toLocaleString('en-IN')}`;
        const result = await whatsappService.sendText(phone, msg, {
            instanceName,
            mode,
            messageType: 'connectivity_test',
            metadata: { triggered_by: req.user?.id || null },
        });
        res.json({
            success: true,
            message: `Test message sent via ${result.instanceName} (+${result.senderPhone || 'connected'})`,
            data: result,
        });
    } catch (error) {
        res.status(error.status || 500).json({
            success: false,
            message: error.message || 'WhatsApp test send failed',
            code: error.code || null,
        });
    }
};

/**
 * Send template message
 * POST /api/whatsapp/send-template
 */
exports.sendTemplateMessage = async (req, res) => {
    try {
        const { templateName, phone, variables, instanceName = 'default' } = req.body;
        
        if (!templateName || !phone) {
            return res.status(400).json({
                success: false,
                message: 'Template name and phone are required'
            });
        }
        
        const whatsappService = getWhatsAppService();
        const result = await whatsappService.sendTemplateMessage(
            templateName,
            phone,
            variables,
            instanceName
        );
        
        res.json(result);
    } catch (error) {
        console.error('Error sending template message:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to send template message',
            error: error.message
        });
    }
};

/**
 * Get message templates
 * GET /api/whatsapp/templates
 */
exports.getTemplates = async (req, res) => {
    try {
        const { category, type } = req.query;
        
        let query = 'SELECT * FROM wa_message_templates WHERE is_active = true';
        const params = [];
        
        if (category) {
            params.push(category);
            query += ` AND category = $${params.length}`;
        }
        
        if (type) {
            params.push(type);
            query += ` AND template_type = $${params.length}`;
        }
        
        query += ' ORDER BY priority DESC, template_name ASC';
        
        const result = await pool.query(query, params);
        
        res.json({
            success: true,
            templates: result.rows
        });
    } catch (error) {
        console.error('Error getting templates:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get templates',
            error: error.message
        });
    }
};

/**
 * Create or update template
 * POST /api/whatsapp/templates
 */
exports.saveTemplate = async (req, res) => {
    try {
        const {
            id,
            templateName,
            templateType,
            category,
            subject,
            messageBody,
            variables,
            isActive
        } = req.body;
        
        if (!templateName || !messageBody || !category) {
            return res.status(400).json({
                success: false,
                message: 'Template name, message body, and category are required'
            });
        }
        
        let result;
        
        if (id) {
            // Update existing template
            result = await pool.query(
                `UPDATE wa_message_templates
                 SET template_name = $1, template_type = $2, category = $3,
                     subject = $4, message_body = $5, variables = $6,
                     is_active = $7, updated_at = CURRENT_TIMESTAMP
                 WHERE id = $8
                 RETURNING *`,
                [templateName, templateType, category, subject, messageBody, 
                 JSON.stringify(variables || []), isActive !== false, id]
            );
        } else {
            // Create new template
            result = await pool.query(
                `INSERT INTO wa_message_templates
                 (template_name, template_type, category, subject, message_body, 
                  variables, is_active, created_by)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 RETURNING *`,
                [templateName, templateType, category, subject, messageBody,
                 JSON.stringify(variables || []), isActive !== false, req.user?.id]
            );
        }
        
        res.json({
            success: true,
            message: id ? 'Template updated successfully' : 'Template created successfully',
            template: result.rows[0]
        });
    } catch (error) {
        console.error('Error saving template:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to save template',
            error: error.message
        });
    }
};

/**
 * Delete template
 * DELETE /api/whatsapp/templates/:id
 */
exports.deleteTemplate = async (req, res) => {
    try {
        const { id } = req.params;
        
        await pool.query(
            'UPDATE wa_message_templates SET is_active = false WHERE id = $1',
            [id]
        );
        
        res.json({
            success: true,
            message: 'Template deleted successfully'
        });
    } catch (error) {
        console.error('Error deleting template:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to delete template',
            error: error.message
        });
    }
};

/**
 * Get message logs
 * GET /api/whatsapp/logs
 */
exports.getMessageLogs = async (req, res) => {
    try {
        const { 
            status, 
            messageType, 
            phone, 
            startDate, 
            endDate, 
            limit = 100, 
            offset = 0 
        } = req.query;
        
        let query = `
            SELECT l.*, t.template_name, i.instance_name
            FROM wa_message_logs l
            LEFT JOIN wa_message_templates t ON l.template_id = t.id
            LEFT JOIN wa_instances i ON l.instance_id = i.id
            WHERE 1=1
        `;
        const params = [];
        
        if (status) {
            params.push(status);
            query += ` AND l.status = $${params.length}`;
        }
        
        if (messageType) {
            params.push(messageType);
            query += ` AND l.message_type = $${params.length}`;
        }
        
        if (phone) {
            params.push(`%${phone}%`);
            query += ` AND l.recipient_phone LIKE $${params.length}`;
        }
        
        if (startDate) {
            params.push(startDate);
            query += ` AND l.created_at >= $${params.length}`;
        }
        
        if (endDate) {
            params.push(endDate);
            query += ` AND l.created_at <= $${params.length}`;
        }
        
        query += ` ORDER BY l.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        const countParams = params.slice(0, params.length - 2);
        let countWhere = 'WHERE 1=1';
        let cIdx = 1;
        if (status) countWhere += ` AND l.status = $${cIdx++}`;
        if (messageType) countWhere += ` AND l.message_type = $${cIdx++}`;
        if (phone) countWhere += ` AND l.recipient_phone LIKE $${cIdx++}`;
        if (startDate) countWhere += ` AND l.created_at >= $${cIdx++}`;
        if (endDate) countWhere += ` AND l.created_at <= $${cIdx++}`;
        const countResult = await pool.query(`SELECT COUNT(*) FROM wa_message_logs l ${countWhere}`, countParams);
        
        res.json({
            success: true,
            logs: result.rows,
            total: parseInt(countResult.rows[0].count),
            limit: parseInt(limit),
            offset: parseInt(offset)
        });
    } catch (error) {
        console.error('Error getting message logs:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get message logs',
            error: error.message
        });
    }
};

/**
 * Get WhatsApp settings
 * GET /api/whatsapp/settings
 */
exports.getSettings = async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM wa_settings ORDER BY category, setting_key'
        );
        
        // Convert to key-value object
        const settings = {};
        result.rows.forEach(row => {
            let value = row.setting_value;
            
            // Parse value based on type
            if (row.setting_type === 'boolean') {
                value = value === 'true';
            } else if (row.setting_type === 'number') {
                value = parseFloat(value);
            } else if (row.setting_type === 'json') {
                value = JSON.parse(value);
            }
            
            settings[row.setting_key] = {
                value,
                type: row.setting_type,
                category: row.category,
                description: row.description
            };
        });
        
        res.json({
            success: true,
            settings
        });
    } catch (error) {
        console.error('Error getting settings:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get settings',
            error: error.message
        });
    }
};

/**
 * Update WhatsApp setting
 * PUT /api/whatsapp/settings/:key
 */
exports.updateSetting = async (req, res) => {
    try {
        const { key } = req.params;
        const { value } = req.body;
        
        // Get current setting
        const current = await pool.query(
            'SELECT * FROM wa_settings WHERE setting_key = $1',
            [key]
        );
        
        if (current.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Setting not found'
            });
        }
        
        // Convert value to string based on type
        let stringValue = value;
        if (typeof value === 'object') {
            stringValue = JSON.stringify(value);
        } else {
            stringValue = String(value);
        }
        
        await pool.query(
            `UPDATE wa_settings 
             SET setting_value = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP
             WHERE setting_key = $3`,
            [stringValue, req.user?.id, key]
        );
        
        res.json({
            success: true,
            message: 'Setting updated successfully'
        });
    } catch (error) {
        console.error('Error updating setting:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update setting',
            error: error.message
        });
    }
};

/**
 * Get analytics/dashboard data
 * GET /api/whatsapp/analytics
 */
exports.getAnalytics = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        
        // Total messages by status
        const statusStats = await pool.query(`
            SELECT status, COUNT(*) as count
            FROM wa_message_logs
            ${startDate ? `WHERE created_at >= $1` : ''}
            ${startDate && endDate ? `AND created_at <= $2` : endDate ? `WHERE created_at <= $1` : ''}
            GROUP BY status
        `, startDate && endDate ? [startDate, endDate] : startDate ? [startDate] : endDate ? [endDate] : []);
        
        // Messages by type
        const typeStats = await pool.query(`
            SELECT message_type, COUNT(*) as count
            FROM wa_message_logs
            ${startDate ? `WHERE created_at >= $1` : ''}
            ${startDate && endDate ? `AND created_at <= $2` : endDate ? `WHERE created_at <= $1` : ''}
            GROUP BY message_type
        `, startDate && endDate ? [startDate, endDate] : startDate ? [startDate] : endDate ? [endDate] : []);
        
        // Daily message count (last 7 days)
        const dailyStats = await pool.query(`
            SELECT DATE(created_at) as date, COUNT(*) as count, status
            FROM wa_message_logs
            WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
            GROUP BY DATE(created_at), status
            ORDER BY date DESC
        `);
        
        // Instance stats
        const instanceStats = await pool.query(`
            SELECT i.instance_name, i.status, i.phone_number,
                   COUNT(l.id) as total_messages,
                   COUNT(CASE WHEN l.status = 'sent' THEN 1 END) as sent_count,
                   COUNT(CASE WHEN l.status = 'delivered' THEN 1 END) as delivered_count
            FROM wa_instances i
            LEFT JOIN wa_message_logs l ON i.id = l.instance_id
            GROUP BY i.id, i.instance_name, i.status, i.phone_number
        `);
        
        // Reshape statusStats array into named counts
        const statusMap = {};
        statusStats.rows.forEach(r => { statusMap[r.status] = parseInt(r.count); });

        // Reshape typeStats array into byType object
        const byType = {};
        typeStats.rows.forEach(r => { byType[r.message_type] = parseInt(r.count); });

        // Count unique recipient numbers
        const uniqueResult = await pool.query(`SELECT COUNT(DISTINCT recipient_phone) as count FROM wa_message_logs`);
        const uniqueIncomingResult = await pool.query(`SELECT COUNT(DISTINCT sender_phone) as count FROM wa_incoming_messages`);
        const incomingTotal = await pool.query(`SELECT COUNT(*) as count FROM wa_incoming_messages`);

        res.json({
            success: true,
            analytics: {
                // Named totals for dashboard cards
                totalSent: (statusMap['sent'] || 0) + (statusMap['delivered'] || 0) + (statusMap['read'] || 0),
                delivered: statusMap['delivered'] || 0,
                failed: statusMap['failed'] || 0,
                pending: statusMap['pending'] || 0,
                uniqueNumbers: Math.max(parseInt(uniqueResult.rows[0].count), parseInt(uniqueIncomingResult.rows[0].count)),
                totalIncoming: parseInt(incomingTotal.rows[0].count),
                // Detailed breakdowns
                byType,
                dailyStats: dailyStats.rows,
                instanceStats: instanceStats.rows,
                // Raw arrays kept for backward compat
                statusStats: statusStats.rows,
                typeStats: typeStats.rows
            }
        });
    } catch (error) {
        console.error('Error getting analytics:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get analytics',
            error: error.message
        });
    }
};

/**
 * Get incoming messages
 * GET /api/whatsapp/incoming
 */
exports.getIncomingMessages = async (req, res) => {
    try {
        const { limit = 50, offset = 0, isRead } = req.query;
        
        let query = `
            SELECT m.*, i.instance_name
            FROM wa_incoming_messages m
            LEFT JOIN wa_instances i ON m.instance_id = i.id
            WHERE 1=1
        `;
        const params = [];
        
        if (isRead !== undefined) {
            params.push(isRead === 'true');
            query += ` AND m.is_read = $${params.length}`;
        }
        
        query += ` ORDER BY m.received_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
        params.push(limit, offset);
        
        const result = await pool.query(query, params);
        
        res.json({
            success: true,
            messages: result.rows
        });
    } catch (error) {
        console.error('Error getting incoming messages:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get incoming messages',
            error: error.message
        });
    }
};

/**
 * Mark incoming message as read
 * PUT /api/whatsapp/incoming/:id/read
 */
exports.markMessageRead = async (req, res) => {
    try {
        const { id } = req.params;
        
        await pool.query(
            'UPDATE wa_incoming_messages SET is_read = true WHERE id = $1',
            [id]
        );
        
        res.json({
            success: true,
            message: 'Message marked as read'
        });
    } catch (error) {
        console.error('Error marking message as read:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to mark message as read',
            error: error.message
        });
    }
};

/**
 * Get conversations list (grouped by phone number)
 * GET /api/whatsapp/conversations
 */
exports.getConversations = async (req, res) => {
    try {
        const { search, unreadOnly } = req.query;
        
        let query = `
            WITH latest_messages AS (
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
                lm.sender_phone,
                lm.sender_name,
                lm.message_content as last_message,
                lm.received_at as last_message_time,
                COALESCE(uc.unread_count, 0) as unread_count,
                COALESCE(sc.sent_count, 0) as sent_count,
                sc.last_sent_at,
                CASE 
                    WHEN lm.received_at > sc.last_sent_at OR sc.last_sent_at IS NULL 
                    THEN 'incoming'
                    ELSE 'outgoing'
                END as last_message_type
            FROM latest_messages lm
            LEFT JOIN unread_counts uc ON lm.sender_phone = uc.sender_phone
            LEFT JOIN sent_counts sc ON lm.sender_phone = sc.recipient_phone
            WHERE 1=1
        `;
        
        const params = [];
        
        if (search) {
            params.push(`%${search}%`);
            query += ` AND (lm.sender_phone LIKE $${params.length} OR lm.sender_name ILIKE $${params.length})`;
        }
        
        if (unreadOnly === 'true') {
            query += ` AND COALESCE(uc.unread_count, 0) > 0`;
        }
        
        query += ` ORDER BY 
            CASE 
                WHEN lm.received_at > sc.last_sent_at OR sc.last_sent_at IS NULL 
                THEN lm.received_at
                ELSE sc.last_sent_at
            END DESC`;
        
        const result = await pool.query(query, params);
        
        res.json({
            success: true,
            conversations: result.rows
        });
    } catch (error) {
        console.error('Error getting conversations:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get conversations',
            error: error.message
        });
    }
};

/**
 * Get conversation history with a specific phone number
 * GET /api/whatsapp/conversations/:phone
 */
exports.getConversationHistory = async (req, res) => {
    try {
        const { phone } = req.params;
        const { limit = 100, offset = 0 } = req.query;
        
        // Get incoming messages
        const incomingQuery = `
            SELECT 
                id,
                'incoming' as direction,
                message_content as content,
                message_type as type,
                media_url,
                received_at as timestamp,
                is_read,
                sender_name,
                NULL as status
            FROM wa_incoming_messages
            WHERE sender_phone = $1
        `;
        
        // Get outgoing messages
        const outgoingQuery = `
            SELECT 
                id,
                'outgoing' as direction,
                message_content as content,
                message_type as type,
                media_url,
                sent_at as timestamp,
                true as is_read,
                recipient_name as sender_name,
                status
            FROM wa_message_logs
            WHERE recipient_phone = $1
            AND status IN ('sent', 'delivered', 'read', 'failed')
        `;
        
        // Combine and sort
        const combinedQuery = `
            WITH all_messages AS (
                ${incomingQuery}
                UNION ALL
                ${outgoingQuery}
            )
            SELECT * FROM all_messages
            ORDER BY timestamp DESC
            LIMIT $2 OFFSET $3
        `;
        
        const result = await pool.query(combinedQuery, [phone, limit, offset]);
        
        // Mark all incoming messages as read
        await pool.query(
            'UPDATE wa_incoming_messages SET is_read = true WHERE sender_phone = $1 AND is_read = false',
            [phone]
        );
        
        res.json({
            success: true,
            messages: result.rows.reverse(), // Oldest first for chat display
            phone
        });
    } catch (error) {
        console.error('Error getting conversation history:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get conversation history',
            error: error.message
        });
    }
};

/**
 * Reply to a conversation
 * POST /api/whatsapp/conversations/:phone/reply
 */
exports.replyToConversation = async (req, res) => {
    try {
        const { phone } = req.params;
        const { message, instanceName = 'default' } = req.body;
        
        if (!message || !phone) {
            return res.status(400).json({
                success: false,
                message: 'Phone and message are required'
            });
        }
        
        // Check if WhatsApp is connected first
        const instanceCheck = await pool.query(
            'SELECT status, instance_name FROM wa_instances WHERE instance_name = $1 AND is_active = true',
            [instanceName]
        );
        
        if (instanceCheck.rows.length === 0) {
            return res.status(503).json({
                success: false,
                message: 'WhatsApp instance not found. Please check Connection Status tab.',
                needsConnection: true
            });
        }
        
        if (instanceCheck.rows[0].status !== 'connected') {
            return res.status(503).json({
                success: false,
                message: `WhatsApp is ${instanceCheck.rows[0].status}. Please connect WhatsApp first from Connection Status tab.`,
                needsConnection: true,
                currentStatus: instanceCheck.rows[0].status
            });
        }
        
        // Send message via WhatsApp
        const whatsappService = getWhatsAppService();
        const result = await whatsappService.sendMessage(instanceName, phone, message);
        
        // Log the outgoing message in database
        await pool.query(
            `INSERT INTO wa_message_logs 
             (instance_id, recipient_phone, recipient_name, message_content, 
              message_type, status, whatsapp_message_id, sent_at, metadata)
             VALUES 
             ((SELECT id FROM wa_instances WHERE instance_name = $1), 
              $2, $3, $4, 'manual_reply', 'sent', $5, CURRENT_TIMESTAMP, $6)`,
            [
                instanceName,
                phone,
                '', // recipient_name - empty for now
                message, // message_content
                result.messageId, // whatsapp_message_id
                JSON.stringify({ 
                    source: 'live_chat', 
                    admin_id: req.user?.id || null,
                    timestamp: new Date().toISOString() 
                })
            ]
        );
        
        res.json({
            success: true,
            message: 'Reply sent successfully',
            data: result
        });
    } catch (error) {
        console.error('Error sending reply:', error);
        
        // Handle specific error messages
        if (error.message.includes('not connected')) {
            return res.status(503).json({
                success: false,
                message: 'WhatsApp is not connected. Please connect from Connection Status tab first.',
                needsConnection: true,
                error: error.message
            });
        }
        
        res.status(500).json({
            success: false,
            message: 'Failed to send reply',
            error: error.message
        });
    }
};

/**
 * Mark all messages from a phone as read
 * PUT /api/whatsapp/conversations/:phone/mark-read
 */
exports.markConversationRead = async (req, res) => {
    try {
        const { phone } = req.params;
        
        await pool.query(
            'UPDATE wa_incoming_messages SET is_read = true WHERE sender_phone = $1',
            [phone]
        );
        
        res.json({
            success: true,
            message: 'Conversation marked as read'
        });
    } catch (error) {
        console.error('Error marking conversation as read:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to mark conversation as read',
            error: error.message
        });
    }
};

/**
 * Get unread message count
 * GET /api/whatsapp/conversations/unread/count
 */
exports.getUnreadCount = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT COUNT(DISTINCT sender_phone) as conversation_count,
                    COUNT(*) as message_count
             FROM wa_incoming_messages
             WHERE is_read = false`
        );
        
        res.json({
            success: true,
            unreadConversations: parseInt(result.rows[0].conversation_count),
            unreadMessages: parseInt(result.rows[0].message_count)
        });
    } catch (error) {
        console.error('Error getting unread count:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get unread count',
            error: error.message
        });
    }
};

/**
 * Get AI Chatbot status
 * GET /api/whatsapp/ai/status
 */
exports.getAIStatus = async (req, res) => {
    try {
        const whatsappAI = require('../services/whatsappAIService');
        const status = whatsappAI.getStatus();
        
        res.json({
            success: true,
            aiStatus: status
        });
    } catch (error) {
        console.error('Error getting AI status:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to get AI status',
            error: error.message
        });
    }
};

/**
 * Enable/Disable AI Chatbot
 * PUT /api/whatsapp/ai/toggle
 */
exports.toggleAI = async (req, res) => {
    try {
        const { enabled } = req.body;
        const whatsappAI = require('../services/whatsappAIService');
        
        whatsappAI.setEnabled(enabled);
        
        res.json({
            success: true,
            message: `AI Chatbot ${enabled ? 'enabled' : 'disabled'}`,
            enabled: enabled
        });
    } catch (error) {
        console.error('Error toggling AI:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to toggle AI',
            error: error.message
        });
    }
};

/**
 * Test AI response (for testing without sending real message)
 * POST /api/whatsapp/ai/test
 */
exports.testAI = async (req, res) => {
    try {
        const { message, phone = '1234567890' } = req.body;
        
        if (!message) {
            return res.status(400).json({
                success: false,
                message: 'Message is required'
            });
        }
        
        const whatsappAI = require('../services/whatsappAIService');
        const result = await whatsappAI.processIncomingMessage(phone, message, 'Test User');
        
        res.json({
            success: true,
            aiResponse: result
        });
    } catch (error) {
        console.error('Error testing AI:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to test AI',
            error: error.message
        });
    }
};

module.exports = exports;

/**
 * Reset/Clear WhatsApp instance session and generate a fresh QR code
 * POST /api/whatsapp/instances/:instanceName/reset
 *
 * Wipes session_data, phone_number and qr_code from the DB, removes the
 * in-memory socket, then immediately starts a new createInstance() so a
 * fresh QR code is ready within seconds.
 */
exports.resetInstance = async (req, res) => {
    try {
        const { instanceName } = req.params;
        const whatsappService  = getWhatsAppService();

        const result = await whatsappService.resetInstance(instanceName);

        res.json(result);
    } catch (error) {
        console.error('Error resetting instance:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to reset instance',
            error: error.message
        });
    }
};
