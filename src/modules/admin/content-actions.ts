"use server";

import { randomUUID } from "node:crypto";
import { codeSchema } from "@/modules/sheets/model";
import { revalidatePath } from "next/cache";
import { invalidatePublicMenu } from "@/modules/catalog/menu-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/modules/auth/session";
import { normalizeNumber } from "@/modules/orders/settings";
import { convertCatalogCents } from "@/modules/catalog/pricing";
import { cents, decimalCents, mapOptionAmounts, optionGroups, parseGroupFields, parseGroups, uuidList, variantMediaIds } from "@/modules/products/options";
import { contentFields, panelFor, parseOptions } from "./config";
import { productStatus, statusFlags } from "./product-status";
import { deleteCatalogEntries, moveCategory } from "./catalog-mutations";

export type FormStatus = { error?: string; success?: string; redirectTo?: string };

const uniqueIds = (value: unknown) => [...new Set(uuidList.parse(value))];
const slugify = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const slugSuffix = () => "-" + randomUUID().slice(0, 8);
const commands = z.enum(["publish", "unpublish", "activate", "deactivate", "archive", "restore", "move", "order", "duplicate", "delete", "nest"]);

export async function saveContent(section: string, suppliedId: string | null, _: FormStatus, form: FormData): Promise<FormStatus> {
  const panel = panelFor(section);
  if (!panel) return { error: "Sección inválida." };
  const user = await requireUser(panel.admin);
  const id = panel.singleton ? panel.kind.toLowerCase() : suppliedId;
  if (!panel.singleton && id && !z.uuid().safeParse(id).success) return { error: "Registro inválido." };

  const values = Object.fromEntries(form);
  let savedId: string;
  try {
    const isProduct = panel.kind === "PRODUCT";
    const saveDraft = isProduct && values.productDraft === "1";
    const usesCategoryPicker = isProduct && form.has("productCategory");
    const selectedCategory = usesCategoryPicker && values.productCategory ? z.uuid().parse(values.productCategory) : null;
    const managed = ["PRODUCT", "CATEGORY", "COMBO", "PROMOTION", "HOURS", "ANNOUNCEMENT"].includes(panel.kind);
    const status = managed ? statusFlags(productStatus.parse(saveDraft ? "draft" : values.productStatus)) : undefined;
    const content = contentFields.parse({
      name: values.name, description: values.description ?? "", position: 0,
      published: panel.singleton || !saveDraft && (status?.published ?? values.published === "on"),
      categoryId: !usesCategoryPicker && ["PRODUCT", "CATEGORY"].includes(panel.kind) ? values.categoryId || null : null,
      mediaId: panel.media ? values.mediaId || null : null,
    });
    if (panel.kind === "CONTACT") Object.assign(values, normalizeNumber(String(values.whatsapp ?? ""), String(values.countryCode ?? "")));
    const options = parseOptions(panel.kind, Object.fromEntries(panel.fields.filter(field => field.name !== "price").map(field => {
      const value = values[field.name] ?? field.initial;
      if (panel.kind === "PROMOTION" && field.name === "bannerEyebrow"
        && values[field.name + "Mode"] !== "custom") return [field.name, undefined];
      if (field.type === "checkbox") return [field.name, value === "on"];
      if (field.type === "days") {
        const days = form.getAll(field.name).map(Number);
        return [field.name, !days.length && form.has("day") ? [Number(form.get("day"))] : days];
      }
      if (field.type === "currencies") return [field.name, form.getAll(field.name)];
      if (field.type === "targets") return [field.name, form.getAll(field.name)];
      if (field.type === "list") return [field.name, String(value).split(/[,\r\n]+/).map(text => text.trim()).filter(Boolean)];
      if (field.type === "groups") return [field.name, form.has("groupsJson") ? parseGroupFields(values.groupsJson) : parseGroups(String(value))];
      return [field.name, value];
    })));
    if ("opens" in options && Boolean(options.opens) !== Boolean(options.closes)) {
      return { error: "Completa ambas horas o deja ambas vacías." };
    }
    if ("starts" in options && options.starts && options.ends && options.starts >= options.ends) {
      return { error: "El fin debe ser posterior al inicio." };
    }
    if (panel.kind === "PROMOTION" && values.promotionScope === "selected" && "targets" in options && !options.targets.length) {
      return { error: "Selecciona al menos una categoría o un platillo para la promoción." };
    }

    const comboIds = panel.kind === "COMBO" ? uniqueIds(form.getAll("products")) : [];
    const quantities = comboIds.map(productId => ({
      productId, quantity: z.coerce.number().int().min(1).max(50).parse(form.get("quantity-" + productId) ?? 1),
    }));
    const sequence = panel.media && form.has("mediaSequence") ? uniqueIds(String(values.mediaSequence ?? "").split(",").filter(Boolean)) : null;
    if (sequence) content.mediaId = sequence[0] ?? null;
    if (panel.kind === "ANNOUNCEMENT" && content.published && !content.mediaId) {
      return { error: "Selecciona una imagen o un video antes de activar el aviso." };
    }
    const gallery = sequence ? sequence.slice(1) : ["PRODUCT", "COMBO"].includes(panel.kind)
      ? uniqueIds(String(values.gallery ?? "").split(",").map(value => value.trim()).filter(Boolean)) : [];
    const assignments = panel.kind === "CATEGORY" ? uniqueIds(form.getAll("assign")) : [];
    const priced = panel.kind === "PRODUCT" || panel.kind === "COMBO";
    const priceCents = priced ? decimalCents(String(values.price || "0")) : null;
    const legacySubcategory = isProduct && !usesCategoryPicker && values.subcategoryId ? z.uuid().parse(values.subcategoryId) : null;
    if (panel.kind === "COMBO" && content.published && !comboIds.length) {
      return { error: "Selecciona al menos un platillo para publicar el paquete." };
    }
    if ("orderOpens" in options && Boolean(options.orderOpens) !== Boolean(options.orderCloses)) {
      return { error: "Completa las dos horas del horario de pedidos o deja ambas vacías." };
    }
    if ("ordering" in options && options.ordering && !options.whatsapp) {
      return { error: "Configura el número de WhatsApp antes de habilitar los pedidos." };
    }

    savedId = await db().$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(672555)::text`;
      if (panel.kind === "PROMOTION" && "exclusions" in options) {
        const references = [...new Set([...options.targets, ...options.exclusions])];
        if (references.length && await tx.content.count({ where: { id: { in: references }, kind: { in: ["CATEGORY", "PRODUCT", "COMBO"] }, archivedAt: null } }) !== references.length) {
          throw new Error("Selecciona categorías, platillos o paquetes vigentes para la promoción.");
        }
      }
      if (panel.kind === "ANNOUNCEMENT" && content.mediaId) {
        const assets = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "media_assets" WHERE id = ${content.mediaId}::uuid AND (mime_type LIKE 'image/%' OR mime_type LIKE 'video/%') FOR KEY SHARE`;
        if (!assets.length) throw new Error("Selecciona una imagen o un video válido para el aviso.");
      }
      const existing = id ? await tx.content.findFirst({ where: { id, kind: panel.kind }, select: { position: true, categoryId: true, description: true } }) : null;
      if (panel.kind === "HOURS" && existing && !form.has("description")) content.description = existing.description;
      const tail = !id ? await tx.content.aggregate({ where: { kind: panel.kind }, _max: { position: true } }) : null;
      content.position = existing?.position ?? ((tail?._max.position ?? -1) + 1);
      let storedOptions = options;
      let storedPrice = priceCents;
      const priceInMxn = isProduct && values.pricingCurrency === "MXN";
      if (priceInMxn || "base" in options) await tx.$queryRaw`SELECT pg_advisory_xact_lock(672553)::text`;
      const existingProduct = isProduct && id ? await tx.content.findFirst({
        where: { id, kind: "PRODUCT", archivedAt: null }, select: { slug: true, priceCents: true, options: true },
      }) : null;
      const slug = isProduct ? existingProduct?.slug ||
        (slugify(content.name).slice(0, 100).replace(/-$/, "") || "platillo") + slugSuffix() : null;

      if (priceInMxn && "groups" in options) {
        const currency = await tx.content.findUnique({ where: { id: "currency" }, select: { options: true } });
        const money = parseOptions("CURRENCY", currency?.options ?? {});
        if (money.base !== "MXN") {
          const toStored = (amount: number, original?: number | null) => {
            if (original != null && convertCatalogCents(original, money.base, "MXN", money) === amount) return original;
            return cents.parse(convertCatalogCents(amount, "MXN", money.base, money));
          };
          const previousGroups = existingProduct ? parseOptions("PRODUCT", existingProduct.options).groups : [];
          storedPrice = toStored(priceCents ?? 0, existingProduct?.priceCents);
          const groups = mapOptionAmounts(options.groups, (amount, group, choice) => toStored(amount,
            previousGroups.find(entry => entry.name === group)?.choices.find(entry => entry.name === choice)?.cents));
          storedOptions = { ...options, groups: optionGroups.parse(groups) };
        }
      }
      if (existingProduct && "nutrition" in storedOptions) {
        storedOptions = { ...storedOptions, nutrition: parseOptions("PRODUCT", existingProduct.options).nutrition };
      }
      if ("base" in options) {
        const previous = await tx.content.findUnique({ where: { id: "currency" }, select: { options: true } });
        const prior = parseOptions("CURRENCY", previous?.options ?? {});
        const from = prior.base;
        const changed = prior.rate !== options.rate || prior.direction !== options.direction;
        storedOptions = { ...options, updatedAt: changed || !prior.updatedAt ? new Date().toISOString() : prior.updatedAt };
        if (options.base !== from) {
          const convert = (value: number) => cents.parse(convertCatalogCents(value, from, options.base, prior));
          const records = await tx.content.findMany({ where: { kind: { in: ["PRODUCT", "COMBO", "PROMOTION"] } } });
          for (const entry of records) {
            if (entry.kind === "PRODUCT") {
              const product = parseOptions("PRODUCT", entry.options);
              const groups = optionGroups.parse(mapOptionAmounts(product.groups, convert));
              await tx.content.update({ where: { id: entry.id }, data: { priceCents: convert(entry.priceCents ?? 0), options: { ...product, groups } } });
            } else if (entry.kind === "COMBO") {
              await tx.content.update({ where: { id: entry.id }, data: { priceCents: convert(entry.priceCents ?? 0) } });
            } else {
              const offer = parseOptions("PROMOTION", entry.options);
              if (offer.method === "fixed" || offer.method === "price") {
                await tx.content.update({ where: { id: entry.id }, data: { options: { ...offer, amount: convert(offer.amount) } } });
              }
            }
          }
        }
      }
      if ("type" in options && options.type !== "text" && content.published) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(672552)::text`;
        const duplicate = await tx.content.findFirst({
          where: { kind: "SECTION", published: true, archivedAt: null, ...(id ? { id: { not: id } } : {}),
            options: { path: ["type"], equals: options.type } },
        });
        if (duplicate) throw new Error("Selecciona otro tipo de sección. Ya hay una publicada de este tipo.");
      }
      const category = selectedCategory ? await tx.content.findFirst({
        where: { id: selectedCategory, kind: "CATEGORY", archivedAt: null }, select: { id: true, categoryId: true },
      }) : null;
      if (selectedCategory && !category) throw new Error("Selecciona una categoría o subcategoría válida.");
      const categoryId = category?.categoryId ?? category?.id ?? content.categoryId;
      const subcategoryId = category?.categoryId ? category.id : legacySubcategory;
      if (categoryId && (categoryId === id || !await tx.content.findFirst({
        where: { id: categoryId, kind: "CATEGORY", categoryId: null, archivedAt: null },
      }))) throw new Error("Selecciona una categoría principal válida.");
      if (legacySubcategory && (!categoryId || !await tx.content.findFirst({
        where: { id: legacySubcategory, kind: "CATEGORY", categoryId, archivedAt: null },
      }))) throw new Error("Selecciona una subcategoría de la categoría elegida.");
      if (id && panel.kind === "CATEGORY" && existing?.categoryId !== content.categoryId) await moveCategory(tx, id, content.categoryId);
      if (comboIds.length && await tx.content.count({ where: { id: { in: comboIds }, kind: "PRODUCT" } }) !== comboIds.length) {
        throw new Error("Selecciona platillos válidos.");
      }
      if ("scheduleId" in options && options.scheduleId && !await tx.content.findFirst({ where: { id: options.scheduleId, kind: "HOURS" } })) {
        throw new Error("Selecciona una regla de horario válida.");
      }
      if ("logoId" in options && options.logoId) {
        const logo = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "media_assets" WHERE id = ${options.logoId}::uuid AND mime_type LIKE 'image/%' FOR KEY SHARE`;
        if (!logo.length) throw new Error("Selecciona un logotipo válido.");
      }
      if ("groups" in options) {
        const images = variantMediaIds(options.groups);
        if (images.length) {
          const found = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "media_assets" WHERE id IN (${Prisma.join(images.map(id => Prisma.sql`${id}::uuid`))}) AND mime_type LIKE 'image/%' FOR KEY SHARE`;
          if (found.length !== images.length) throw new Error("Selecciona fotografías válidas para las variantes.");
        }
      }
      if ("deliveryImageId" in options && options.deliveryImageId) {
        const image = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "media_assets" WHERE id = ${options.deliveryImageId}::uuid AND mime_type LIKE 'image/%' FOR KEY SHARE`;
        if (!image.length) throw new Error("Selecciona una imagen válida para la zona de entrega.");
      }

      const active = status?.active ?? (!form.has("manageStatus") || values.active === "on");
      if (isProduct && !active) storedOptions = { ...storedOptions, available: false };
      if (isProduct && values.sheetCode) {
        const code = codeSchema.parse(values.sheetCode);
        const reserved = await tx.$queryRaw<{ contentId: string }[]>`SELECT "contentId" FROM "CatalogCode" WHERE code=${code}`;
        if (reserved.some(row => row.contentId !== id)) throw new Error("Revisa el identificador: está reservado para otro platillo. Elige otro código de 001 a 999.");
      }
      const data = { ...content, categoryId, subcategoryId, options: storedOptions, active,
        ...(isProduct && values.sheetCode ? { sheetCode: codeSchema.parse(values.sheetCode) } : {}),
        priceCents: storedPrice, slug };
      const record = panel.singleton && id
        ? await tx.content.upsert({ where: { id }, update: data, create: { ...data, id, kind: panel.kind } })
        : id
          ? await tx.content.update({ where: { id, kind: panel.kind, archivedAt: null }, data })
          : await tx.content.create({ data: { ...data, kind: panel.kind } });
      if (panel.kind === "COMBO") {
        await tx.comboItem.deleteMany({ where: { comboId: record.id } });
        await tx.comboItem.createMany({ data: quantities.map(item => ({ comboId: record.id, ...item })) });
      }
      if (sequence || ["PRODUCT", "COMBO"].includes(panel.kind)) {
        await tx.contentMedia.deleteMany({ where: { contentId: record.id } });
        await tx.contentMedia.createMany({ data: gallery.map((mediaId, position) => ({ mediaId, position, contentId: record.id })) });
      }
      if (assignments.length) {
        await tx.content.updateMany({ where: { id: { in: assignments }, kind: "PRODUCT", archivedAt: null },
          data: { categoryId: content.categoryId ?? record.id, subcategoryId: content.categoryId ? record.id : null } });
      }
      await tx.audit.create({ data: { userId: user.id, action: "Guardar", target: panel.title + " / " + record.name } });
      return record.id;
    }, { timeout: 20000 });
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? "Revisa los campos." };
    if (error instanceof Error && /^(Selecciona|Revisa)/.test(error.message)) return { error: error.message };
    return { error: "No se pudo guardar. Comprueba los datos y las referencias del registro." };
  }
  invalidatePublicMenu();
  revalidatePath(`/admin/${section}`);
  const draft = form.get("productDraft") === "1" && panel.kind === "PRODUCT";
  return { success: draft ? "Borrador guardado correctamente." : id ? "Cambios guardados correctamente." : "Registro creado correctamente.",
    ...(!id ? { redirectTo: `/admin/${section}?editar=${savedId}` } : {}) };
}

export async function manageContent(section: string, ids: string[], command: z.infer<typeof commands>, categoryId?: string): Promise<FormStatus> {
  const panel = panelFor(section);
  if (!panel || panel.singleton || panel.kind === "SECTION") return { error: "Sección inválida." };
  const actor = await requireUser(panel.admin);
  try {
    const valid = uniqueIds(ids);
    const operation = commands.parse(command);
    if (!valid.length) return { error: "Selecciona al menos un registro." };
    await db().$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(672555)::text`;
      const list = await tx.content.findMany({ where: { id: { in: valid }, kind: panel.kind }, include: { comboItems: true, gallery: true } });
      if (list.length !== valid.length) throw new Error("Revisa la selección.");
      if (operation === "duplicate") {
        const tail = await tx.content.aggregate({ where: { kind: panel.kind }, _max: { position: true } });
        let position = (tail._max.position ?? -1) + 1;
        for (const source of list) {
          const copy = await tx.content.create({ data: {
            kind: source.kind, name: (source.name + " (copia)").slice(0, 120), description: source.description,
            options: source.options ?? {}, ...statusFlags("draft"), priceCents: source.priceCents, usdCents: source.usdCents,
            categoryId: source.categoryId, subcategoryId: source.subcategoryId, mediaId: source.mediaId, position: position++,
            slug: source.slug ? source.slug.slice(0, 140).replace(/-$/, "") + slugSuffix() : null,
          } });
          await tx.comboItem.createMany({ data: source.comboItems.map(item => ({ ...item, comboId: copy.id })) });
          await tx.contentMedia.createMany({ data: source.gallery.map(item => ({ ...item, contentId: copy.id })) });
        }
      } else if (operation === "delete") {
        await deleteCatalogEntries(tx, valid);
      } else if (operation === "nest") {
        if (panel.kind !== "CATEGORY" || valid.length !== 1) throw new Error("Selecciona una sola categoría para moverla.");
        await moveCategory(tx, valid[0], categoryId ? z.uuid().parse(categoryId) : null);
      } else if (operation === "order") {
        await tx.$executeRaw`
          WITH ranked AS (
            SELECT id, (ROW_NUMBER() OVER (ORDER BY position, name, id) - 1)::int AS slot
            FROM "Content" WHERE kind = ${panel.kind}::"ContentKind"
          ), incoming AS (
            SELECT id, sequence FROM unnest(ARRAY[${Prisma.join(valid)}]::text[]) WITH ORDINALITY AS items(id, sequence)
          ), slots AS (
            SELECT slot, ROW_NUMBER() OVER (ORDER BY slot) AS sequence
            FROM ranked JOIN incoming USING (id)
          ), reordered AS (
            SELECT ranked.id, COALESCE(slots.slot, ranked.slot) AS position
            FROM ranked LEFT JOIN incoming USING (id) LEFT JOIN slots ON slots.sequence = incoming.sequence
          )
          UPDATE "Content" entry SET position = reordered.position, "updatedAt" = CURRENT_TIMESTAMP
          FROM reordered WHERE entry.id = reordered.id AND entry.position <> reordered.position
        `;
      } else if (operation === "move") {
        const target = categoryId ? await tx.content.findFirst({ where: { id: z.uuid().parse(categoryId), kind: "CATEGORY", categoryId: null, archivedAt: null } }) : null;
        if (panel.kind !== "PRODUCT" || (categoryId && !target)) throw new Error("Selecciona una categoría principal válida.");
        await tx.content.updateMany({ where: { id: { in: valid } }, data: { categoryId: target?.id ?? null, subcategoryId: null } });
      } else {
        const edits = {
          publish: statusFlags("active"), unpublish: statusFlags("draft"),
          activate: statusFlags("active"), deactivate: statusFlags("inactive"),
          archive: { archivedAt: new Date(), active: false, published: false },
          restore: { archivedAt: null, active: true, published: false },
        };
        if (!["restore", "archive"].includes(operation) && list.some(record => record.archivedAt)) {
          throw new Error("Revisa la selección. Restaura los registros archivados primero.");
        }
        if (["publish", "activate"].includes(operation) && panel.kind === "COMBO" && list.some(record => !record.comboItems.length)) {
          throw new Error("Selecciona paquetes con al menos un platillo para publicar.");
        }
        if (["publish", "activate"].includes(operation) && panel.kind === "ANNOUNCEMENT" && list.some(record => !record.mediaId)) {
          throw new Error("Selecciona una imagen o un video en cada aviso antes de activarlo.");
        }
        if (panel.kind === "PRODUCT" && ["deactivate", "archive"].includes(operation)) {
          for (const record of list) {
            const options = record.options && typeof record.options === "object" && !Array.isArray(record.options) ? record.options : {};
            await tx.content.update({ where: { id: record.id }, data: { ...edits[operation], options: { ...options, available: false } } });
          }
        } else await tx.content.updateMany({ where: { id: { in: valid } }, data: edits[operation] });
      }
      await tx.audit.create({ data: { userId: actor.id, action: "Gestión de catálogo: " + operation, target: panel.title + " · " + list.length } });
    });
    invalidatePublicMenu();
    revalidatePath(`/admin/${section}`);
    return { success: operation === "duplicate" ? "Copia creada con su configuración. La encontrarás como borrador al final del listado." : operation === "delete" ? "Registros eliminados correctamente." : "Cambios aplicados." };
  } catch (error) {
    return { error: error instanceof Error && /^(Selecciona|Revisa)/.test(error.message) ? error.message : "No se pudo aplicar el cambio." };
  }
}

export async function removeContent(section: string, id: string): Promise<FormStatus> {
  const panel = panelFor(section);
  if (!panel || panel.singleton || !z.uuid().safeParse(id).success) return { error: "Registro inválido." };
  const user = await requireUser(panel.admin);
  await db().$transaction(async tx => {
    const record = await tx.content.update({ where: { id, kind: panel.kind },
      data: { archivedAt: new Date(), published: false, active: false } });
    await tx.audit.create({ data: { userId: user.id, action: "Archivar", target: panel.title + " / " + record.name } });
  });
  invalidatePublicMenu();
  revalidatePath(`/admin/${section}`);
  redirect(`/admin/${section}`);
}
