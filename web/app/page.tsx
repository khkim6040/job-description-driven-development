import { IndexPage, indexMetadata } from "@/app/_components/pages";

export const metadata = indexMetadata("en");

export default function Page() {
  return <IndexPage lang="en" />;
}
