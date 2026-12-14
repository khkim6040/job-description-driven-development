import { DemoPage, demoMetadata, demoParams } from "@/app/_components/DemoPage";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = demoParams;

export async function generateMetadata({ params }: Props) {
  return demoMetadata("ko", (await params).slug);
}

export default async function Page({ params }: Props) {
  return <DemoPage lang="ko" slug={(await params).slug} />;
}
