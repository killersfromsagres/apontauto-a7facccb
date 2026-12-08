import { MapPin, ArrowUpRight } from "lucide-react";

const OPERATION_ADDRESS = "Maria Servidei Demarchi, 123 · Demarchi · São Bernardo do Campo - SP";
const MAPS_URL = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(OPERATION_ADDRESS + ", Brasil");

export function AuthOperationLocation({ className = "" }: { className?: string }) {
  return (
    <a className={`pulsar-auth-location ${className}`} href={MAPS_URL} target="_blank" rel="noopener noreferrer" aria-label={`Local da operação: ${OPERATION_ADDRESS}. Abrir Google Maps em nova aba.`}>
      <MapPin size={22} strokeWidth={1.7} aria-hidden />
      <span><strong>Local da operação</strong><small>{OPERATION_ADDRESS}</small></span>
      <ArrowUpRight size={16} aria-hidden />
    </a>
  );
}
