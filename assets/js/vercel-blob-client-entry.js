import { upload } from "@vercel/blob/client";

window.SakamotoPrivateBlobUpload = function (pathname, file, handleUploadUrl, clientPayload) {
  return upload(pathname, file, {
    access: "private",
    handleUploadUrl,
    clientPayload,
    multipart: file.size >= 5 * 1024 * 1024
  });
};
