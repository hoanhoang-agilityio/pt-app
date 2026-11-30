import { Image as ImageIcon, Sticker } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PinView } from "@/features/chat-pins/types";

interface PinPreviewProps {
  pin: Pick<PinView, "kind" | "text">;
}

// One line about a pinned message: its text or caption, or an icon with
// "Photo" / "Sticker" when there is none.
export const PinPreview = ({ pin }: PinPreviewProps) => {
  const t = useTranslations("chatPins");

  if (pin.kind === "sticker") {
    return (
      <>
        <Sticker className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
        {t("sticker")}
      </>
    );
  }
  if (pin.kind === "photo") {
    return (
      <>
        <ImageIcon className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
        {pin.text || t("photo")}
      </>
    );
  }
  return <>{pin.text}</>;
};
