import { buildSupportEmail } from "./emailTemplate";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function validateFormData(data) {
  if (!data || typeof data !== "object") {
    return "Invalid request body.";
  }

  const fields = ["name", "email", "category", "subject", "message"];

  for (const field of fields) {
    if (typeof data[field] !== "string" || !data[field].trim()) {
      return `Please provide a valid ${field}.`;
    }
  }

  if (data.name.length > 100) {
    return "Name is too long.";
  }

  if (data.email.length > 254) {
    return "Email address is too long.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return "Please provide a valid email address.";
  }

  if (data.category.length > 80) {
    return "Invalid category.";
  }

  if (data.subject.length > 200) {
    return "Subject is too long.";
  }

  if (data.message.length > 10000) {
    return "Message is too long.";
  }

  return null;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders,
      });
    }

    const url = new URL(request.url);

    if (url.pathname !== "/api/email") {
      return jsonResponse(
        { success: false, message: "Endpoint not found." },
        404,
      );
    }

    if (request.method !== "POST") {
      return jsonResponse(
        { success: false, message: "Method not allowed." },
        405,
      );
    }

    try {
      const contentType = request.headers.get("Content-Type") || "";

      if (!contentType.toLowerCase().includes("application/json")) {
        return jsonResponse(
          { success: false, message: "JSON is required." },
          415,
        );
      }

      const contentLength = Number(request.headers.get("Content-Length") || 0);

      if (contentLength > 15000) {
        return jsonResponse(
          { success: false, message: "Request is too large." },
          413,
        );
      }

      const data = await request.json();

      const validationError = validateFormData(data);

      if (validationError) {
        return jsonResponse({ success: false, message: validationError }, 400);
      }

      if (!env.RESEND_API_KEY || !env.RESEND_FROM || !env.SUPPORT_TO) {
        console.error("Email service configuration is incomplete.");

        return jsonResponse(
          {
            success: false,
            message: "Support service is temporarily unavailable.",
          },
          503,
        );
      }

      const name = data.name.trim().replace(/[\r\n]+/g, " ");
      const email = data.email.trim();
      const category = data.category.trim().replace(/[\r\n]+/g, " ");
      const subject = data.subject.trim().replace(/[\r\n]+/g, " ");
      const message = data.message.trim();

      const { html, text } = buildSupportEmail({
        name,
        email,
        category,
        subject,
        message,
      });

      const emailPayload = {
        from: env.RESEND_FROM,
        to: [env.SUPPORT_TO],
        reply_to: email,
        subject: `[Corestat] ${category} - ${subject}`,
        html,
        text,
      };

      const resendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(emailPayload),
      });

      const resendResult = await resendResponse.json();

      if (!resendResponse.ok) {
        console.error(
          "Resend delivery failed:",
          resendResponse.status,
          resendResult,
        );

        return jsonResponse(
          {
            success: false,
            message: "Unable to deliver your support request.",
          },
          502,
        );
      }

      return jsonResponse({
        success: true,
        message: "Your message has been sent successfully!",
      });
    } catch (error) {
      console.error("Corestat Worker Error:", error);

      return jsonResponse(
        {
          success: false,
          message: "Something went wrong. Please try again later.",
        },
        500,
      );
    }
  },
};
