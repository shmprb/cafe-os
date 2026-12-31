import Image from "next/image";
import { MediaTheme } from "@astryxdesign/core/theme";
import s from "./stage.module.css";

export const openDome = "/landing/dome-lifted.webp";
const size = { width: 1200, height: 900, unoptimized: true };

/** The closed dome, beside the form on wide screens. */
export function SideStage({ customer = false }: { customer?: boolean }) {
  return (
    <div className={s.side}>
      <MediaTheme mode="dark">
        <div className={s.stage}><div className={s.pictures}><Image {...size} alt="" src={customer ? "/landing/coffee.webp" : "/landing/dome-closed.webp"} /></div></div>
      </MediaTheme>
    </div>
  );
}

/** The dome lifts once, when setup has been saved. */
export function FinishStage() {
  return (
    <div className={s.finish}>
      <MediaTheme mode="dark">
        <div className={s.stage}>
          <div className={s.pictures}>
            <Image {...size} alt="" className={s.closed} src="/landing/dome-closed.webp" loading="eager" />
            <Image {...size} alt="" className={s.open} src={openDome} loading="eager" />
          </div>
        </div>
      </MediaTheme>
    </div>
  );
}
