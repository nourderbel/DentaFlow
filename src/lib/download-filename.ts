export function clinicDownloadFilename(filename: string, clinicName: string) {
  const sanitize = (value: string) => value
    .trim()
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[. ]+$/g, "");
  const safeClinicName = sanitize(clinicName) || "cabinet";
  const safeFilename = sanitize(filename) || "document";
  return `${safeClinicName}-${safeFilename}`;
}
