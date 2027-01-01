import { Workshops } from '../../../../src/workshops';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Workshops route="merchantDetail" bookingId={id} />;
}
