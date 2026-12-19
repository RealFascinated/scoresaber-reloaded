CREATE TABLE "scoresaber-realms" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"startDate" text NOT NULL,
	"endDate" text,
	"isAcceptingScores" boolean NOT NULL,
	"hasPP" boolean NOT NULL,
	"hasHistory" boolean NOT NULL,
	"decayFactor" double precision NOT NULL
);
