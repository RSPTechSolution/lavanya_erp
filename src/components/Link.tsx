import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Next's Link without prefetching. Every page here is built fresh from the database, so a prefetch cannot
 * be shown on click; it only kept the server busy with a request per visible link while someone waited.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
