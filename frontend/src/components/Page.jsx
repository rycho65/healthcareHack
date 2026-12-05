// Desktop page shell: grey ground, content column, mock-data footer.
export default function Page({ header, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-ground">
      {header}
      {children}
      <footer className="mt-auto px-12 pt-2 pb-4 text-center text-small text-muted">
        Local experiment. Ratings and wait times are sample data.
      </footer>
    </div>
  );
}

// Phone-sized shell for what the patient sees. Full width on a real phone,
// a centered 390 by 844 frame on a larger screen.
export function Phone({ children, className = '' }) {
  return (
    <div className="flex min-h-screen justify-center bg-ground sm:items-center sm:py-8">
      <div
        className={
          'flex min-h-screen w-full max-w-[390px] flex-col bg-phone px-5 pt-5 pb-6 sm:min-h-[844px] sm:shadow-card ' + className
        }
      >
        {children}
      </div>
    </div>
  );
}
