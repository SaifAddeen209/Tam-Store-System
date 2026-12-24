"use client";

export default function PanelError({ retry }: { retry: () => void }) {
  return (
    <section className="box stack-s">
      <h1>تعذّر فتح هذه الصفحة</h1>
      <p>لم يتغير شيء في الطلبات. حاول مرة أخرى.</p>
      <div><button type="button" className="btn ink" onClick={retry}>المحاولة مرة أخرى</button></div>
    </section>
  );
}
