const WEB3FORMS_URL = "https://api.web3forms.com/submit";

export const submitForm = async (formData) => {
  try {
    const accessKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY;

    if (!accessKey) {
      throw new Error("Support service is not configured.");
    }

    const payload = {
      access_key: accessKey,
      from_name: "Corestat Support",
      name: formData.name.trim(),
      email: formData.email.trim(),
      replyto: formData.email.trim(),
      subject: `[Corestat] ${formData.category} - ${formData.subject.trim()}`,
      message: formData.message.trim(),
      category: formData.category,
      botcheck: "",
    };

    const response = await fetch(WEB3FORMS_URL, {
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
      message: "Your message has been sent successfully!",
    };
  } catch (error) {
    console.error("Corestat Support Error:", error);

    return {
      success: false,
      message: error.message || "Something went wrong. Please try again later.",
    };
  }
};
