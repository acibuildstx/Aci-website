(function () {
  const esc = window.ACI_UI.escape;
  function setupServiceForm() {
    const form = document.getElementById("serviceRequestForm");
    let selectedFiles = [];
    const fileInput = document.getElementById("projectFiles");
    const previewList = document.getElementById("filePreviewList");
    const feedback = document.getElementById("formFeedback");
    const submitBtn = document.getElementById("submitBtn");

    function renderFileList() {
      previewList.innerHTML = selectedFiles.map((f, i) => `
        <li>
          <span>${esc(f.name)} (${(f.size / (1024 * 1024)).toFixed(1)} MB)</span>
          <button type="button" data-rm="${i}" aria-label="Remove file" style="background:none;border:none;color:#B42318;cursor:pointer;font-weight:700;">✕</button>
        </li>
      `).join("");
      previewList.querySelectorAll("[data-rm]").forEach(btn => {
        btn.onclick = () => {
          selectedFiles.splice(Number(btn.dataset.rm), 1);
          renderFileList();
        };
      });
    }

    fileInput.addEventListener("change", () => {
      const incoming = Array.from(fileInput.files || []);
      for (const f of incoming) {
        if (selectedFiles.length >= 5) { showFeedback("Maximum 5 attachments allowed.", "error"); break; }
        if (!/^(image\/(jpeg|jpg|png|webp|heic|heif)|video\/(mp4|quicktime))$/i.test(f.type)) { showFeedback("Please select JPEG, PNG, WebP, HEIC/HEIF, MP4 or MOV files.", "error"); continue; }
        if (f.size > 25 * 1024 * 1024) {
          showFeedback(`"${esc(f.name)}" exceeds the 25MB per-file limit.`, "error");
          continue;
        }
        selectedFiles.push(f);
      }
      fileInput.value = "";
      renderFileList();
    });

    function showFeedback(msg, type) {
      feedback.textContent = msg;
      feedback.className = `form-feedback ${type}`;
      feedback.hidden = false;
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      feedback.hidden = true;

      const name = document.getElementById("custName").value.trim();
      const phone = document.getElementById("custPhone").value.trim();
      const email = document.getElementById("custEmail").value.trim();
      const location = document.getElementById("custLocation").value.trim();
      const service = document.getElementById("serviceType").value;
      const propertyType = document.getElementById("propertyType").value;
      const description = document.getElementById("projectDesc").value.trim();
      const honeypot = document.getElementById("website_url").value;

      if (!form.reportValidity()) return;
      if (selectedFiles.reduce((n, f) => n + f.size, 0) > 30 * 1024 * 1024) {
        showFeedback("Please keep all attachments together below 30MB.", "error"); return;
      }
      if (!name || !phone || !email || !location || !description) {
        showFeedback("Please complete all required fields marked with *.", "error");
        return;
      }

      submitBtn.disabled = true;
      const submitLabel = submitBtn.textContent;
      submitBtn.textContent = "SENDING REQUEST...";

      try {
        const fd = new FormData();
        fd.append("name", name);
        fd.append("phone", phone);
        fd.append("email", email);
        fd.append("location", location);
        fd.append("service", service);
        fd.append("propertyType", propertyType);
        const details = ["requestRole", "requestCompany", "requestDeadline"]
          .map(id => document.getElementById(id))
          .filter(field => field?.value.trim())
          .map(field => `${field.dataset.detailLabel}: ${field.value.trim()}`);
        fd.append("description", [...details, description].join("\n"));
        const accessNotes = form.elements.namedItem("accessNotes")?.value.trim();
        if (accessNotes) fd.append("accessNotes", accessNotes);
        fd.append("website_url", honeypot);
        selectedFiles.forEach(file => fd.append("files", file));

        const res = await fetch("/api/submit-inquiry", { method: "POST", body: fd });
        const result = await res.json();

        if (!res.ok || !result.saved) {
          throw new Error(result.error || "Unable to submit request. Please call 409-919-0038.");
        }

        form.reset();
        selectedFiles = [];
        renderFileList();
        if (result.notification === "accepted") {
          showFeedback("Email sent.", "success");
        } else {
          showFeedback(`Your service request and files have been saved, but the email notification failed or could not be confirmed. Please call 409-919-0038 and quote your reference. Reference: ${result.inquiryId}`, "error");
        }
      } catch (err) {
        showFeedback(err.message, "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = submitLabel;
      }
    });
  }

  setupServiceForm();
})();
