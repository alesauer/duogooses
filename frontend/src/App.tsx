import { APP_NAME } from './lib/utils';

export function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-black tracking-tight text-slate-900">{APP_NAME}</h1>
      <p className="mt-2 text-base font-semibold text-slate-600">
        Plataforma de aprendizagem gamificada mobile-first para o ensino superior.
      </p>
    </main>
  );
}
