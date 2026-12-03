import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ui } from "@/lib/ui-language";

export function VehicleQrScanner({
  onScan,
  disabled,
}: {
  onScan: (code: string) => void;
  disabled: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const callback = useRef(onScan);
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    callback.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!active || disabled || !video.current) return;
    const preview = video.current;
    let closed = false;
    let stop: (() => void) | undefined;
    async function start() {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (closed) return;
        const controls = await new BrowserQRCodeReader().decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } }, audio: false },
          preview,
          (result, _error, camera) => {
            if (!result || closed) return;
            closed = true;
            camera.stop();
            setActive(false);
            callback.current(result.getText());
          },
        );
        stop = () => controls.stop();
        if (closed) stop();
      } catch {
        if (closed) return;
        setError(ui("تعذر فتح الكاميرا. تحقق من إذن الكاميرا ثم حاول مجددًا."));
        setActive(false);
      }
    }
    void start();
    return () => {
      closed = true;
      stop?.();
    };
  }, [active, disabled]);

  return (
    <div className="space-y-3">
      {active && (
        <video ref={video} muted playsInline className="mx-auto w-full max-w-md rounded-lg" />
      )}
      <Button
        type="button"
        disabled={disabled}
        onClick={() => {
          setError("");
          setActive(!active);
        }}
      >
        <Camera className="size-4" />
        {ui(active ? "إغلاق الكاميرا" : "مسح رمز المركبة")}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
