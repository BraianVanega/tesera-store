-- Entrega de la parte de stock propio (pedido mixto en MdP).
ALTER TABLE "Order" ADD COLUMN "localDeliveredAt" TIMESTAMP(3);
