
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

// Create logs directory if it doesn't exist
const logsDir = path.join(__dirname, '../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Setup Postmark transporter
const transporter = nodemailer.createTransport({
  host: "smtp.postmarkapp.com",
  port: 587,
  secure: false,
  auth: {
    user: "postmark", // always "postmark"
    pass: process.env.POSTMARK_API_TOKEN, // your Postmark Server API Token
  },
});

async function sendVerificationEmail(email, token) {
  const verificationUrl = `${process.env.WEB_URL || 'http://localhost:5173'}/verify-email/${token}`;
  
  const mailOptions = {
    from: '"Lost But Found Naija" <no-reply@haqqtech.site>', // must match domain verified in Postmark
    to: email,
    subject: 'Verify Your Lost But Found Naija Account',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #008751;">Welcome to Lost But Found Naija! 🇳🇬</h2>
        <p>Thank you for registering. Please verify your email by clicking below:</p>
        <a href="${verificationUrl}" style="background: #008751; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
          Verify Email
        </a>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Verification email sent to ${email}`);
  } catch (error) {
    console.error("❌ Failed to send verification email:", error);

    // Log to file fallback
    const emailLog = { ...mailOptions, verificationUrl, timestamp: new Date().toISOString() };
    const logFile = path.join(logsDir, 'emails.log');
    fs.appendFileSync(logFile, JSON.stringify(emailLog) + '\n');
  }
}

async function sendNotificationEmail(email, subject, message) {
  const mailOptions = {
    from: '"Lost But Found Naija" <no-reply@haqqtech.site>',
    to: email,
    subject,
    html: `<p>${message}</p>`,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Notification email sent to ${email}`);
  } catch (error) {
    console.error("❌ Failed to send notification email:", error);

    // Log to file fallback
    const emailLog = { ...mailOptions, timestamp: new Date().toISOString() };
    const logFile = path.join(logsDir, 'emails.log');
    fs.appendFileSync(logFile, JSON.stringify(emailLog) + '\n');
  }
}

module.exports = {
  sendVerificationEmail,
  sendNotificationEmail
};
