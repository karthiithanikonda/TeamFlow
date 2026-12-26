export const FormError = ({ message }: { message?: string }) => (message ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{message}</p> : null);
