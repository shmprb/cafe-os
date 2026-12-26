/** One approved template and exact header per provider mapping. No arbitrary URLs. */
export async function dispatch(job, config, send = fetch) {
  const channel = config?.[job.channel];
  const template = channel?.templates?.[job.template];
  if (
    !template ||
    template.header !== job.header ||
    !channel.token ||
    !/^\+91[6-9]\d{9}$/.test(job.phone)
  )
    return { status: "failed" };
  const sms = job.channel === "sms";
  if (
    !sms &&
    (job.channel !== "whatsapp" ||
      !/^v\d+\.\d+$/.test(channel.version) ||
      !/^\d+$/.test(channel.phoneId))
  )
    return { status: "failed" };
  const phone = job.phone.slice(1);
  const endpoint = sms
    ? "https://control.msg91.com/api/v5/flow"
    : "https://graph.facebook.com/" +
      channel.version +
      "/" +
      channel.phoneId +
      "/messages";
  const auth = sms
    ? { authkey: channel.token }
    : { Authorization: "Bearer " + channel.token };
  // MSG91 selects the registered sender from the approved template.
  const body = sms
    ? {
        template_id: job.template,
        short_url: "0",
        recipients: [{ mobiles: phone, VAR1: job.body }],
      }
    : {
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: job.template,
          language: { code: template.language || "en" },
          components: ["header", "body"].map((type) => ({
            type,
            parameters: [{ type: "text", text: job[type] }],
          })),
        },
      };
  try {
    const res = await send(endpoint, {
      method: "POST",
      headers: {
        ...auth,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { status: res.status >= 500 ? "unknown" : "failed" };
    const data = await res.json();
    const id = sms
      ? data.type === "success"
        ? data.message
        : null
      : data.messages?.[0]?.id;
    return typeof id === "string" && id
      ? { status: "accepted", id }
      : { status: data.type === "error" ? "failed" : "unknown" };
  } catch {
    return { status: "unknown" };
  }
}
