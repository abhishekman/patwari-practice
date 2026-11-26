"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { MAX_PDF_BYTES } from "@/lib/validations/pdf";

/** Uploads straight to private storage via a presigned URL, then registers the file. */
export function PdfUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function upload(file: File) {
    setMessage(null);
    if (file.type !== "application/pdf" || !/\.pdf$/i.test(file.name)) return setMessage({ ok: false, text: "Please choose a PDF file." });
    if (file.size > MAX_PDF_BYTES) return setMessage({ ok: false, text: "PDF must be 100 MB or smaller." });
    try {
      setProgress(0);
      const res = await fetch("/api/admin/pdf/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, size: file.size, contentType: file.type }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not start upload.");

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", body.url);
        xhr.setRequestHeader("Content-Type", "application/pdf");
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress((e.loaded / e.total) * 100);
        xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}).`)));
        xhr.onerror = () => reject(new Error("Upload failed. Check your connection (and the bucket's CORS settings)."));
        xhr.send(file);
      });

      const reg = await fetch("/api/admin/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: body.key, originalName: file.name }),
      });
      const regBody = await reg.json();
      if (!reg.ok) throw new Error(regBody.error ?? "Could not register the PDF.");
      setMessage({ ok: true, text: "Uploaded. Processing has started; progress appears below." });
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <Button onClick={() => input.current?.click()} disabled={progress !== null}>
            {progress !== null ? <Loader2 className="animate-spin" /> : <FileUp />} Upload PDF
          </Button>
          <span className="text-sm text-muted-foreground">PDF only, up to 100 MB. Scanned and text PDFs in Hindi and English are supported.</span>
        </div>
        {progress !== null && <Progress value={progress} label="Upload progress" />}
        {message && <p role="status" className={message.ok ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</p>}
      </CardContent>
    </Card>
  );
}
