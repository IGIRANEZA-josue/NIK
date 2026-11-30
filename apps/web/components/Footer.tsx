export function Footer() {
  return (
    <footer className="mt-16 border-t border-stone-200 bg-ink text-stone-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-3">
        <div>
          <p className="font-serif text-lg font-bold text-white">NIK <span className="text-gold">Salon</span></p>
          <p className="mt-2 text-sm">Smart booking & management across Kicukiro, Giporoso and Kibagabaga.</p>
        </div>
        <div className="text-sm">
          <p className="font-semibold text-white">Branches</p>
          <p className="mt-2">Kicukiro · Giporoso · Kibagabaga</p>
        </div>
        <div className="text-sm">
          <p className="font-semibold text-white">Policies</p>
          <p className="mt-2">5-minute grace period · Refundable attendance deposit · Prior notice for late arrival.</p>
        </div>
      </div>
    </footer>
  );
}
