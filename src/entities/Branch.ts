import { Entity, PrimaryGeneratedColumn, Column } from "typeorm";

@Entity("branches")
export class Branch {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 120 })
  name!: string;

  @Column({ type: "varchar", length: 20, unique: true })
  code!: string;

  @Column({ type: "text", nullable: true })
  address!: string | null;

  @Column({ type: "varchar", length: 30, nullable: true })
  phone!: string | null;
}
