const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

const CLOUDINARY_UPLOAD_URL = CLOUDINARY_CLOUD_NAME
  ? `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`
  : "";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BATCH_FILES = 10;

const createCloudinaryError = (message, code) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const getUploadConfigError = () => {
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
    return "Cloudinary is not configured. Please set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET.";
  }
  return "";
};

const sanitizeFolder = (folder) => {
  const clean = String(folder || "products")
    .replace(/\.\./g, "")
    .replace(/[^a-zA-Z0-9/_-]/g, "")
    .replace(/^\/+|\/+$/g, "");
  return clean || "products";
};

const validateImageFile = (file) => {
  if (!file || typeof file !== "object" || typeof file.size !== "number") {
    return createCloudinaryError(
      "Invalid image file.",
      "cloudinary/invalid-file",
    );
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return createCloudinaryError(
      "Unsupported file type. Only JPG, PNG, WebP, AVIF, and GIF images are allowed.",
      "cloudinary/invalid-type",
    );
  }
  if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
    return createCloudinaryError(
      "Image is too large. Maximum allowed size is 5 MB.",
      "cloudinary/file-too-large",
    );
  }
  return null;
};

export const uploadImageToCloudinary = (file, options = {}) => {
  const { folder = "products", onProgress } = options;
  const configError = getUploadConfigError();
  if (configError) {
    return Promise.reject(
      createCloudinaryError(configError, "cloudinary/config-missing"),
    );
  }

  const fileError = validateImageFile(file);
  if (fileError) {
    return Promise.reject(fileError);
  }

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("folder", sanitizeFolder(folder));

    const xhr = new XMLHttpRequest();
    xhr.open("POST", CLOUDINARY_UPLOAD_URL, true);
    xhr.timeout = 120000;

    xhr.upload.onprogress = (event) => {
      if (typeof onProgress === "function" && event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onerror = () => {
      reject(
        createCloudinaryError(
          "Network error while uploading image to Cloudinary.",
          "cloudinary/network-error",
        ),
      );
    };

    xhr.ontimeout = () => {
      reject(
        createCloudinaryError(
          "Upload timed out. Please try again.",
          "cloudinary/timeout",
        ),
      );
    };

    xhr.onabort = () => {
      reject(
        createCloudinaryError("Upload was canceled.", "cloudinary/canceled"),
      );
    };

    xhr.onload = () => {
      try {
        const result = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && result.secure_url) {
          resolve({
            url: result.secure_url,
            publicId: result.public_id || null,
            format: result.format || null,
          });
          return;
        }
        reject(
          createCloudinaryError(
            result?.error?.message ||
              "Cloudinary upload failed. Please try again.",
            "cloudinary/upload-failed",
          ),
        );
      } catch {
        reject(
          createCloudinaryError(
            "Invalid response from Cloudinary upload endpoint.",
            "cloudinary/invalid-response",
          ),
        );
      }
    };

    xhr.send(formData);
  });
};

export const uploadImagesToCloudinary = async (files, options = {}) => {
  const list = Array.from(files || []).slice(0, MAX_BATCH_FILES);
  const uploadResults = [];
  for (let index = 0; index < list.length; index += 1) {
    const file = list[index];
    const result = await uploadImageToCloudinary(file, options);
    uploadResults.push(result);
  }
  return uploadResults;
};

export const deleteCloudinaryImages = async (_publicIds = []) => {
  void _publicIds;
  return;
};
