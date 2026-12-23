/** Logo while the app or the sign-in screen loads: same picture as vite.config puts in the phone build's index.html. */
export function Splash() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#f2f7fe]">
      <img src="/dexter-logo.png" alt="Dexter India" className="w-40" />
    </div>
  )
}
