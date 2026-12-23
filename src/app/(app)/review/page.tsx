import { redirect } from 'next/navigation';

export default function ReviewRedirectPage() {
  redirect('/revision?start=today');
}
