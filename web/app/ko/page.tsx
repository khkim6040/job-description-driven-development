import { IndexPage, indexMetadata } from "@/app/_components/IndexPage";

export const metadata = indexMetadata("ko");

export default function Page() {
  return <IndexPage lang="ko" />;
}
