import { createInterface } from "node:readline";
import { connect } from "node:tls";

type MailServer = {
  user: string;
  password: string;
  host?: string;
  port?: number;
};

// Tiêu đề có dấu phải mã hóa thành từng đoạn ngắn, không cắt giữa một chữ
function encodeSubject(subject: string) {
  const parts = [""];
  for (const char of subject.replace(/\s+/g, " ")) {
    if (Buffer.byteLength(parts[parts.length - 1] + char) > 45) parts.push("");
    parts[parts.length - 1] += char;
  }
  return parts
    .map((part) => `=?UTF-8?B?${Buffer.from(part).toString("base64")}?=`)
    .join("\r\n ");
}

// Gửi một thư cho nhiều người. Người nhận không thấy địa chỉ của nhau
// vì địa chỉ chỉ nằm trong lệnh RCPT, không nằm trong nội dung thư.
export async function sendMail(
  { to, subject, text }: { to: string[]; subject: string; text: string },
  { user, password, host = "smtp.gmail.com", port = 465 }: MailServer
) {
  const socket = connect({ host, port, servername: host });
  const failed = new Promise<never>((_, reject) => {
    socket.on("error", reject);
    socket.on("close", () => reject(new Error("SMTP connection closed")));
  });
  failed.catch(() => {});
  socket.setTimeout(15_000, () => socket.destroy(new Error("SMTP timeout")));
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]();

  async function command(line: string | null, expected: string) {
    if (line !== null) socket.write(`${line}\r\n`);
    let reply: string;
    do {
      const next = await Promise.race([lines.next(), failed]);
      if (next.done) throw new Error("SMTP connection closed");
      reply = next.value;
    } while (reply[3] === "-");
    if (!reply.startsWith(expected)) throw new Error(`SMTP: ${reply}`);
  }

  try {
    await command(null, "220");
    await command("EHLO spring-english", "250");
    const login = Buffer.from(`\0${user}\0${password}`).toString("base64");
    await command(`AUTH PLAIN ${login}`, "235");
    await command(`MAIL FROM:<${user}>`, "250");
    let accepted = 0;
    for (const address of to) {
      try {
        await command(`RCPT TO:<${address}>`, "25");
        accepted++;
      } catch (error) {
        // Một địa chỉ sai không làm cả lớp mất thư
        if (socket.destroyed) throw error;
      }
    }
    if (accepted === 0) throw new Error("SMTP: no recipient accepted");
    await command("DATA", "354");
    const body = Buffer.from(text)
      .toString("base64")
      .replace(/.{76}/g, "$&\r\n");
    await command(
      [
        `From: Spring English <${user}>`,
        `To: Spring English <${user}>`,
        `Subject: ${encodeSubject(subject)}`,
        `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
        `Message-ID: <${crypto.randomUUID()}@spring-english>`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        body,
        ".",
      ].join("\r\n"),
      "250"
    );
    socket.write("QUIT\r\n");
  } finally {
    socket.end();
  }
}
