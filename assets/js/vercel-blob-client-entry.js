import { upload } from "@vercel/blob/client";

window.SakamotoPrivateBlobUpload = function (pathname, file, handleUploadUrl, clientPayload, headers) {
  return upload(pathname, file, {
    access: "private",
    handleUploadUrl,
    clientPayload,
    headers: headers || {},
    multipart: file.size >= 5 * 1024 * 1024
  });
};
