import EmailTemplate from "@/components/email-template";
import { MAX_MESSAGE, MAX_NAME } from "@/lib/contact-limits";
import { Resend } from "resend";
import * as React from "react";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const { name, message } = (await request.json().catch(() => null)) ?? {};

  if (typeof message !== "string" || !message.trim()) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }
  if (typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  if (name.trim().length > MAX_NAME || message.trim().length > MAX_MESSAGE) {
    return NextResponse.json({ error: "Name or message is too long" }, { status: 400 });
  }

  const resend = new Resend(process.env.RESEND_API_KEY);

  try {
    const { error } = await resend.emails.send({
      from: "onboarding@resend.dev",
      to: "kelsonqu@gmail.com",
      subject: `Message from ${name.trim().replace(/\s+/g, " ")}`,
      react: EmailTemplate({
        message: message.trim(),
        name: name.trim(),
      }) as React.ReactElement,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to send email";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
