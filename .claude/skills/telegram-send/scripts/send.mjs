// Sends the text received on stdin to TELEGRAM_CHAT_ID through the Telegram Bot API.
// Never print the request URL: it contains the bot token.
const TIMEOUT_MS = 10_000;

function fail(message) {
  // Redact the token in case an upstream error description echoes it.
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  console.error(`Error: ${token ? message.replaceAll(token, "[token]") : message}`);
  process.exitCode = 1;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").trim();
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token) return fail("falta TELEGRAM_BOT_TOKEN en .env.local.");
  if (!chatId) return fail("falta TELEGRAM_CHAT_ID en .env.local.");

  const text = await readStdin();
  if (!text) return fail("el mensaje está vacío.");

  let result;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    result = await response.json();
  } catch (error) {
    // Only the error name: messages may include the URL.
    return fail(`no se pudo contactar con Telegram (${error?.name ?? "desconocido"}).`);
  }

  if (!result?.ok) {
    return fail(`Telegram rechazó el mensaje: ${result?.description ?? "sin descripción"}.`);
  }
  console.log(`Mensaje enviado (id ${result.result?.message_id ?? "desconocido"}).`);
}

await main();
