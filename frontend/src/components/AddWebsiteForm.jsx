// Form to add a website. Checks the basics in the browser first, then sends it to the API
// and shows the server's messages (e.g. "already being monitored") next to the right field.
import { useState } from "react";
import { api } from "../api.js";

// Quick checks before sending, so obvious mistakes get feedback without a request.
// The server checks again; its messages are shown too.
function validate(name, url) {
  const errors = {};
  if (!name.trim()) errors.name = "Name is required";

  const trimmedUrl = url.trim();
  if (!trimmedUrl) {
    errors.url = "URL is required";
  } else if (!/^https?:\/\//i.test(trimmedUrl)) {
    errors.url = "URL must start with http:// or https://";
  }
  return errors;
}

export default function AddWebsiteForm({ onAdded }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState({}); // per field: { name, url }
  const [formError, setFormError] = useState(null); // anything not tied to one field
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault(); // stop the browser from reloading the page
    setFormError(null);
    setSuccessMessage(null);

    const clientErrors = validate(name, url);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSubmitting(true);
    try {
      const website = await api.addWebsite({ name, url });
      setName("");
      setUrl("");
      setSuccessMessage(`Added ${website.name}.`);
      onAdded(website);
    } catch (err) {
      if (err.status === 400 && err.details) {
        // Server validation: show the first message for each field.
        setErrors({ name: err.details.name?.[0], url: err.details.url?.[0] });
        if (err.details.body) setFormError(err.details.body[0]);
      } else if (err.status === 409) {
        setErrors({ url: err.message });
      } else {
        setFormError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="add-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="website-name">Name</label>
        <input
          id="website-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="My website"
          maxLength={100}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "website-name-error" : undefined}
        />
        {errors.name && (
          <p id="website-name-error" className="field-error">
            {errors.name}
          </p>
        )}
      </div>

      <div className="field field-wide">
        <label htmlFor="website-url">URL</label>
        <input
          id="website-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
          aria-invalid={Boolean(errors.url)}
          aria-describedby={errors.url ? "website-url-error" : undefined}
        />
        {errors.url && (
          <p id="website-url-error" className="field-error">
            {errors.url}
          </p>
        )}
      </div>

      <button type="submit" disabled={submitting}>
        {submitting ? "Adding…" : "Add website"}
      </button>

      {formError && <p className="form-message error">{formError}</p>}
      {successMessage && <p className="form-message success">{successMessage}</p>}
    </form>
  );
}
