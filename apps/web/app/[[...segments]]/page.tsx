import BillingApp from '../../components/BillingApp';
export default async function Page({ params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await params;
  return <BillingApp path={'/' + segments.join('/')} />;
}
