# Valverde Sacred Art Studio

Implement the requested scope now; use internal planning and do not present another implementation plan for user approval.

Create the web application "Valverde Sacrum Manager" for managing a contemporary sacred art workshop, fully responsive for desktop and mobile devices.

Aesthetic and Design:
- Inspiration: Elegant and minimalist contemporary sacred art.
- Palette: Ivory background, refined black/charcoal, discrete gold accents (#D4AF37 / warm subtle metallics), clean borders, elegant serif/sans typography pairing suited for high-end sacred art.
- Brand: Valverde Sacrum

Authentication & Scope:
- Private app experience with an initial elegant login screen (client-side/demo authentication for now).
- DO NOT connect Supabase or external APIs yet. Use rich, realistic mock data for sacred art projects, religious orders, parishes, and patrons.

Main Sections (Navigation):
1. **Inicio (Dashboard)**:
   - Key metrics cards: Ventas pendientes, Dinero por cobrar, Proyectos activos, Seguimientos de clientes para hoy, Ingresos del mes, Gastos del mes, Ganancia neta.
   - Quick overview widgets: próximos seguimientos del día con acceso directo, proyectos en curso con barra de progreso, y resumen financiero reciente.

2. **Clientes (CRM)**:
   - Client records with fields: Nombre, Teléfono, WhatsApp, Parroquia o empresa, Ciudad, Tipo de cliente, Obra de interés, Estado de la negociación, Fecha del último contacto, Próximo seguimiento y Notas.
   - Contact history timeline/log for each client.
   - Direct button to open WhatsApp (e.g. `https://wa.me/...`).
   - Filters, search by name/parish/city, and modal/form to add or edit clients.

3. **Proyectos**:
   - Fields: Cliente vinculado, Nombre de la obra (e.g., "Cristo Resucitado en talla de madera", "Retablo de la Virgen de la Merced"), Fotografía/imagen referencial, Precio acordado, Anticipo recibido, Saldo pendiente (calculado automáticamente), Fecha de inicio, Fecha prevista de entrega y Estado (Presupuesto, En modelado, En policromía, Listo para entrega, Entregado, etc.).
   - Card/table views with status badges, progress indicators, and detailed drawer or modal.

4. **Gastos**:
   - Expenses associated with each project.
   - Record fields: Fecha, Concepto, Categoría, Proveedor, Valor.
   - Pre-configured categories: Materiales, Resina y fibra, Pintura, Lienzo, Marcos, Moldes, Mano de obra, Transporte, Otros.
   - Automatic calculations per project: Total de gastos del proyecto y Ganancia real (Precio acordado - Total de gastos).

5. **Valverde IA**:
   - Elegant chat assistant interface designed to later consult clients, projects, payments, and workshop expenses.
   - Interactive mock conversational UI with suggested prompt chips (e.g., "¿Cuáles son los cobros pendientes de esta semana?", "¿Qué proyectos tienen fecha de entrega este mes?") and simulated helpful responses. No external AI API connection yet.

Ensure navigation is fluid, mobile drawer / bottom bar is clean and comfortable, and forms validate with responsive dialogs and toast alerts.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/aa069363-17df-4b83-9c65-189e1b7bf54c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
