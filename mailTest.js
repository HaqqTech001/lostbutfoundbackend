// // postmark-test.js
// require("dotenv").config();
// const postmark = require("postmark");

// // Initialize client with your Server API token
// const client = new postmark.ServerClient(process.env.POSTMARK_API_TOKEN);

// // Function to send test email
// async function sendTestEmail() {
//   try {
//     const response = await client.sendEmail({
//       From: "lostbutfoundnaija@haqqtech.site", // must be verified in Postmark
//       To: "lostbutfoundnaija@haqqtech.site",            // replace with your email
//       Subject: "✅ Test Email from Lost But Found Naija",
//       HtmlBody: "<h2>Hello 👋</h2><p>This is a test email sent via <strong>Postmark</strong>.</p>",
//       TextBody: "Hello 👋 This is a test email sent via Postmark.",
//       MessageStream: "outbound",
//     });

//     console.log("📧 Email sent successfully:", response);
//   } catch (error) {
//     console.error("❌ Failed to send email:", error);
//   }
// }

// sendTestEmail();
