const EMAIL_API_URL = import.meta.env.VITE_WORKER_EMAIL_API_URL;

export const submitForm = async (formData) => {
  try {
    if (!EMAIL_API_URL) {
      throw new Error("Support service is not configured.");
    }

    const payload = {
      name: String(formData?.name || "").trim(),
      email: String(formData?.email || "").trim(),
      category: String(formData?.category || "").trim(),
      subject: String(formData?.subject || "").trim(),
      message: String(formData?.message || "").trim(),
    };

    const response = await fetch(EMAIL_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || "Unable to submit your support request.",
      );
    }

    return {
      success: true,
      message: result.message || "Your message has been sent successfully!",
    };
  } catch (error) {
    return {
      success: false,
      message: error.message || "Something went wrong. Please try again later.",
    };
  }
};
