// make-hash.js — turns a password into a safe hash for STAFF_ACCOUNTS.
// Run on your own computer:  node setup/make-hash.js "YourPasswordHere"
// Keep this file out of your website folder if you like; it is only a helper and is never used by the site.
const crypto = require('crypto');
const pw = process.argv[2];
if (!pw) { console.error('Usage: node setup/make-hash.js "YourPasswordHere"'); process.exit(1); }
const salt = crypto.randomBytes(16);
console.log('scrypt:' + salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 32).toString('hex'));
