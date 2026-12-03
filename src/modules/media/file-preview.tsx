"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => setUrl(String(reader.result));
    reader.readAsDataURL(file);
    return () => { reader.onload = null; reader.abort(); };
  }, [file]);
  return <span className="upload-file-preview">{url && file.type.startsWith("image/")
    ? <Image src={url} alt="" fill sizes="64px" unoptimized /> : <span>{file.type.startsWith("image/") ? "Imagen" : "Video"}</span>}</span>;
}
