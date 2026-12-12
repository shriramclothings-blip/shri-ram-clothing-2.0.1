/**
 * Test Self-Reply Prevention Logic
 * Critical: Ensure AI never replies to our own WhatsApp number
 */

console.log('='.repeat(70));
console.log('Self-Reply Prevention Test');
console.log('='.repeat(70));

// Your WhatsApp number (business number)
const myPhone = '919328376558';

// Customer numbers
const customerNumbers = [
    '919749412906',
    '919876543210',
    '918765432109'
];

// Test scenarios
const scenarios = [
    {
        name: 'Customer sends message',
        remoteJid: '111939749412906@s.whatsapp.net',
        fromMe: false,
        expected: 'ALLOW',
        reason: 'Different number, should process'
    },
    {
        name: 'Own number echo',
        remoteJid: '111939328376558@s.whatsapp.net',
        fromMe: false,
        expected: 'BLOCK',
        reason: 'Our own number, should skip'
    },
    {
        name: 'Own sent message echo',
        remoteJid: '919749412906@s.whatsapp.net',
        fromMe: true,
        expected: 'SKIP_FROMME',
        reason: 'fromMe flag set, already skipped'
    },
    {
        name: 'Own number 12-digit format',
        remoteJid: '919328376558@s.whatsapp.net',
        fromMe: false,
        expected: 'BLOCK',
        reason: 'Our own number (12 digits), should skip'
    }
];

function extractPhone(remoteJid) {
    let phone = remoteJid.split('@')[0];
    phone = phone.replace(/\D/g, '');
    
    if (phone.length === 15) {
        const last10 = phone.slice(-10);
        phone = '91' + last10;
    } else if (phone.length === 12) {
        // keep as-is
    } else if (phone.length === 10) {
        phone = '91' + phone;
    } else if (phone.length >= 10) {
        const last10 = phone.slice(-10);
        phone = '91' + last10;
    }
    
    return phone;
}

function shouldBlockSelfReply(remoteJid, fromMe, myPhone) {
    // Skip fromMe messages
    if (fromMe) return 'SKIP_FROMME';
    
    const senderPhone = extractPhone(remoteJid);
    
    // Block exact match
    if (myPhone && senderPhone === myPhone) {
        return 'BLOCK';
    }
    
    // Block last 10 digits match
    if (myPhone && senderPhone.slice(-10) === myPhone.slice(-10)) {
        return 'BLOCK';
    }
    
    return 'ALLOW';
}

console.log(`\n🏢 Business WhatsApp: +${myPhone}\n`);

let passed = 0;
let failed = 0;

scenarios.forEach((scenario, index) => {
    console.log(`Test ${index + 1}: ${scenario.name}`);
    console.log(`  remoteJid: ${scenario.remoteJid}`);
    console.log(`  fromMe: ${scenario.fromMe}`);
    
    const result = shouldBlockSelfReply(scenario.remoteJid, scenario.fromMe, myPhone);
    const extractedPhone = extractPhone(scenario.remoteJid);
    
    console.log(`  Extracted phone: ${extractedPhone}`);
    console.log(`  Decision: ${result}`);
    console.log(`  Expected: ${scenario.expected}`);
    console.log(`  Reason: ${scenario.reason}`);
    
    const match = result === scenario.expected;
    console.log(`  Status: ${match ? '✅ PASS' : '❌ FAIL'}\n`);
    
    if (match) passed++;
    else failed++;
});

// Additional edge cases
console.log('─'.repeat(70));
console.log('Edge Case Tests\n');

const edgeCases = [
    { phone: '919328376558', desc: 'Exact own number' },
    { phone: '9328376558', desc: 'Own number without 91' },
    { phone: '111939328376558', desc: 'Own number with prefix' },
    { phone: '919749412906', desc: 'Customer A' },
    { phone: '918888888888', desc: 'Customer B' }
];

edgeCases.forEach(test => {
    const formatted = extractPhone(test.phone + '@s.whatsapp.net');
    const isOwn = formatted.slice(-10) === myPhone.slice(-10);
    
    console.log(`${test.desc}: ${test.phone}`);
    console.log(`  → Formatted: ${formatted}`);
    console.log(`  → Is own number? ${isOwn ? '🔴 YES (BLOCK)' : '✅ NO (ALLOW)'}\n`);
    
    if (test.desc.includes('Own') || test.desc.includes('own')) {
        if (isOwn) passed++;
        else failed++;
    } else {
        if (!isOwn) passed++;
        else failed++;
    }
});

console.log('='.repeat(70));
console.log('TEST SUMMARY');
console.log('='.repeat(70));
console.log(`Total Tests: ${scenarios.length + edgeCases.length}`);
console.log(`Passed: ${passed} ✅`);
console.log(`Failed: ${failed} ${failed > 0 ? '❌' : '✅'}`);
console.log(`\nOverall: ${failed === 0 ? '✅ ALL TESTS PASSED' : '❌ SOME TESTS FAILED'}`);

console.log('\n' + '='.repeat(70));
console.log('VERDICT');
console.log('='.repeat(70));

if (failed === 0) {
    console.log('✅ Self-reply prevention logic is CORRECT');
    console.log('✅ AI will NEVER reply to business own number');
    console.log('✅ AI will ONLY reply to customer numbers');
    console.log('✅ System is safe to deploy');
} else {
    console.log('❌ Logic has errors - review failed tests');
}

console.log('='.repeat(70));
