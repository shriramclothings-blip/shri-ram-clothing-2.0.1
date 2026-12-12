require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
  try {
    // Check instances
    const instances = await pool.query(
      'SELECT instance_name, status, phone_number, session_data IS NOT NULL as has_session FROM wa_instances'
    );
    console.log('\n=== WA INSTANCES ===');
    console.log(JSON.stringify(instances.rows, null, 2));

    // Check login_alert template
    const tpl = await pool.query(
      "SELECT id, template_name, is_active, message_body FROM wa_message_templates WHERE template_name = 'login_alert'"
    );
    console.log('\n=== login_alert TEMPLATE ===');
    if (tpl.rows.length === 0) console.log('NOT FOUND');
    else console.log(JSON.stringify(tpl.rows[0], null, 2));

    // Check all templates
    const allTpl = await pool.query(
      'SELECT id, template_name, is_active FROM wa_message_templates ORDER BY template_name'
    );
    console.log('\n=== ALL TEMPLATES ===');
    console.log(allTpl.rows.map(r => `${r.is_active ? '✅' : '❌'} ${r.template_name}`).join('\n'));

    // Check wa_settings
    const settings = await pool.query(
      "SELECT setting_key, setting_value FROM wa_settings WHERE setting_key IN ('wa_login_alerts_enabled','wa_general_enabled','wa_order_notifications_enabled')"
    );
    console.log('\n=== WA SETTINGS ===');
    console.log(JSON.stringify(settings.rows, null, 2));

    process.exit(0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
})();
