import { redirect } from 'next/navigation'

/** El alta rápida de filial, prueba e invitados salió de Plantilla; esta ruta solo atiende enlaces antiguos. */
export default function PlantillaInvitadosPage() {
  redirect('/plantilla')
}
