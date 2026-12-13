
import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();
console.log("SMTP_HOST:", process.env.SMTP_HOST);
console.log("SMTP_PORT:", process.env.SMTP_PORT);
console.log("SMTP_USER exists:", !!process.env.SMTP_USER);
console.log("SMTP_PASS exists:", !!process.env.SMTP_PASS);

async function testSMTP() {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  try {
    await transporter.verify();
    const info = await transporter.sendMail({
  from: `"Eshloria" <${process.env.SMTP_USER}>`,
  to: "mdanassiddiqui365@gmail.com",
  subject: "Hostinger SMTP Test",
  text: "Your Hostinger SMTP integration is working!",
});

console.log("Email sent:", info.messageId);
    console.log("SMTP authentication successful!");
  } catch (error) {
    console.error("SMTP Error:", error.message);
  }
}

testSMTP();
