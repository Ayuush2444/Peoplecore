import type { Metadata } from 'next';
import './style.css';

export const metadata: Metadata = { title: 'PeopleCore', description: 'People and workforce management' };


export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

