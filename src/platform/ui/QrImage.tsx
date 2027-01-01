import type { JSX } from "preact";

/** QR code as an image, which can't run scripts, unlike SVG put straight into the page. */
export function QrImage(props: { svg: string; class?: string }): JSX.Element {
  return (
    <img alt="" class={props.class} src={`data:image/svg+xml,${encodeURIComponent(props.svg)}`} />
  );
}
