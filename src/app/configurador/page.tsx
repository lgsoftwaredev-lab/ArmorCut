import type { Metadata } from 'next';
import { ClientConfiguratorView } from '@/components/client/ClientConfiguratorView';

export const metadata: Metadata = {
  title: 'Configurador PPF 3D | PlusCars Detailing',
  description:
    'Elegí tu vehículo, seleccioná en 3D los paneles que querés proteger con PPF y enviá tu configuración al taller.',
};

export default function ClientConfiguratorPage() {
  return <ClientConfiguratorView />;
}

