INSERT INTO "permissions" ("key", "description") VALUES
  ('students.transfer.read', 'View student transfer records and history'),
  ('students.transfer.internal.initiate', 'Initiate an internal student placement transfer'),
  ('students.transfer.internal.review', 'Review internal student placement transfers'),
  ('students.transfer.outgoing.initiate', 'Initiate an inter-school outgoing student transfer'),
  ('students.transfer.outgoing.review', 'Review outgoing inter-school student transfers'),
  ('students.transfer.incoming.review', 'Accept or reject incoming inter-school student transfers'),
  ('students.transfer.complete', 'Complete an approved student transfer'),
  ('students.transfer.cancel', 'Cancel an eligible student transfer')
ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description";
