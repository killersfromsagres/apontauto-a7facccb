import { LocationMap } from "@/components/ui/expand-map";

const OPERATION_ADDRESS = "Maria Servidei Demarchi, 123 · Demarchi · São Bernardo do Campo - SP";
const MAPS_URL = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(OPERATION_ADDRESS + ", Brasil");

export function AuthOperationLocation({ className = "" }: { className?: string }) {
  return (
    <div className={`pulsar-auth-operation-map ${className}`}>
      <p className="pulsar-auth-operation-label">Local da operação</p>
      <LocationMap location={OPERATION_ADDRESS} mapsHref={MAPS_URL} />
    </div>
  );
}
