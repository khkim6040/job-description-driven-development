import { IndexPage, indexMetadata } from "@/app/_components/IndexPage";

export const metadata = indexMetadata("en");

export default function Page() {
  return <IndexPage lang="en" />;
}
